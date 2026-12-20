import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { Agent, request } from 'node:http'
import { join } from 'node:path'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE
if (!out || process.env.BETTER_AUTH_URL !== origin)
  throw Error('Use an isolated local preview')
const api = origin + '/api/wishes?op='
const account = {
  email: randomUUID() + '@example.invalid',
  password: randomUUID(),
}
async function enter(op: 'register' | 'login') {
  const auth = await fetch(api + op, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify(account),
  })
  assert.equal(auth.status, 200)
  const cookie = auth.headers
    .getSetCookie()
    .find((c) => c.includes('session_token='))!
    .split(';')[0]
  const session = await fetch(api + 'session', { headers: { cookie } })
  assert.equal(session.status, 200)
  const { id, sessionId } = await session.json()
  return { cookie, 'x-wishes-user': id, 'x-wishes-session': sessionId }
}
const a = await enter('register')
const b = await enter('login')
assert.ok(
  a['x-wishes-user'] === b['x-wishes-user'] &&
    a['x-wishes-session'] !== b['x-wishes-session'],
)
const audio = readFileSync('public/music/candle-piano.wav')
const reserve = await fetch(api + 'reserve', {
  method: 'POST',
  headers: { ...a, origin, 'content-type': 'application/json' },
  body: JSON.stringify({ kind: 'audio', bytes: audio.length }),
})
assert.equal(reserve.status, 200)
const { key } = await reserve.json()
const upload = {
  ...a,
  origin,
  'x-media-id': key,
  'x-media-offset': '0',
  'content-type': 'application/octet-stream',
  'content-length': String(audio.length),
}
// Pin the rejection and the subsequent read to one HTTP/1.1 connection.
// The valid upload in between uses a separate fetch connection.
const agent = new Agent({ keepAlive: true, maxSockets: 1 })
function send(
  op: 'part' | 'media',
  headers: Record<string, string>,
  body?: Buffer,
) {
  return new Promise<{
    status: number | undefined
    reused: boolean
    bytes: Buffer
  }>((resolve, reject) => {
    const req = request(
      api + op,
      {
        method: body ? 'POST' : 'GET',
        headers,
        agent,
        signal: AbortSignal.timeout(10000),
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            reused: req.reusedSocket,
            bytes: Buffer.concat(chunks),
          }),
        )
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}
try {
  const denied = await send(
    'part',
    { ...upload, 'x-wishes-session': b['x-wishes-session'] },
    audio,
  )
  assert.equal(denied.status, 403)
  const accepted = await fetch(api + 'part', {
    method: 'POST',
    headers: upload,
    body: new Uint8Array(audio),
  })
  assert.equal(accepted.status, 200)
  const read = await send('media', { ...b, origin, 'x-media-id': key })
  assert.equal(read.status, 200)
  assert.ok(read.reused)
  assert.ok(read.bytes.equals(audio))
  writeFileSync(
    join(out, 'keepalive.json'),
    JSON.stringify({
      time: new Date(),
      denied: denied.status,
      upload: accepted.status,
      read: read.status,
      reused: read.reused,
      identical: true,
    }),
  )
} finally {
  agent.destroy()
}
