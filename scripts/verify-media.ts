import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'
import { collect } from '../server/collect'
import { partSize } from '../src/draft/media'
import { defaultDraft } from '../src/draft/model'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE
const directory = process.env.WISH_MEDIA_DIR
const url = new URL(process.env.WW_TEST_DATABASE!)
if (
  !out ||
  !directory ||
  process.env.BETTER_AUTH_URL !== origin ||
  url.host !== '127.0.0.1:56494'
)
  throw Error('Use isolated preview')
const pool = new Pool({ connectionString: url.href })
const checks: string[] = []
async function send(
  headers: Record<string, string>,
  op: string,
  status: number,
  body?: unknown,
) {
  const binary = Buffer.isBuffer(body)
  const response = await fetch(origin + '/api/wishes?op=' + op, {
    headers: {
      origin,
      'content-type': binary ? 'application/octet-stream' : 'application/json',
      ...headers,
    },
    method: body ? 'POST' : 'GET',
    body: binary ? new Uint8Array(body) : JSON.stringify(body),
  })
  assert.equal(
    response.status,
    status,
    op + ' ' + response.status + ' expected ' + status,
  )
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  checks.push(op + ' ' + status)
  return response
}
async function account() {
  const response = await send({}, 'register', 200, {
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
  })
  const cookie = response.headers
    .getSetCookie()
    .find((c) => c.includes('session_token='))!
    .split(';')[0]
  const { id, sessionId } = await (
    await send({ cookie }, 'session', 200)
  ).json()
  return { cookie, 'x-wishes-user': id, 'x-wishes-session': sessionId }
}
const a = await account(),
  b = await account()
const reserve = async (kind: string, bytes: number) =>
  (await (await send(a, 'reserve', 200, { kind, bytes })).json()).key as string
const part = (key: string, offset = 0) => ({
  'x-media-id': key,
  'x-media-offset': String(offset),
})
const photo = readFileSync('public/memories/berries.webp')
const audio = readFileSync('public/music/candle-piano.wav')
const key = await reserve('photo', photo.length)
const track = await reserve('audio', audio.length)
const spec = { kind: 'photo', bytes: photo.length }
for (const [bad, status] of [
  [{}, 401],
  [{ ...a, 'x-wishes-session': '' }, 403],
  [{ ...a, 'x-wishes-user': 'stale' }, 403],
  [{ ...a, origin: 'https://example.invalid' }, 403],
] as const) {
  await send(bad, 'reserve', status, spec)
  await send({ ...bad, ...part(key) }, 'part', status, photo)
  await send({ ...bad, ...part(key) }, 'media', status)
}
await send({ ...b, ...part(key) }, 'part', 404, photo)
await send({ ...a, ...part(key) }, 'media', 404)
await send({ ...a, ...part(key, 2) }, 'part', 400, photo)
await send({ ...a, ...part(key) }, 'part', 200, photo)
await send({ ...a, ...part(key) }, 'part', 400, photo)
await send({ ...a, ...part(track) }, 'part', 200, audio)
await send({ ...b, ...part(key) }, 'media', 404)
await send({ ...a, ...part('../file') }, 'media', 400)
await send(a, 'reserve', 400, {
  ...spec,
  ownerId: 'forged',
  path: 'https://example.invalid',
})
await send(a, 'reserve', 413, { ...spec, bytes: 15 * 1024 ** 2 + 1 })
await send(a, 'reserve', 413, { kind: 'audio', bytes: 20 * 1024 ** 2 + 1 })
await send({ ...a, ...part(key) }, 'part', 413, Buffer.alloc(partSize + 1))
for (const [kind, bytes] of [
  ['audio', photo],
  ['audio', audio.subarray(0, 100)],
  ['photo', audio],
  ['photo', photo.subarray(0, 80)],
  [
    'photo',
    Buffer.from('89504e470d0a1a0a0000000d49484452ffffffffffffffff', 'hex'),
  ],
] as const) {
  const id = await reserve(kind, bytes.length)
  await send({ ...a, ...part(id) }, 'part', 422, bytes)
  await send({ ...a, ...part(id) }, 'media', 404)
}
const range = await send(
  { ...a, ...part(track), range: 'bytes=12-55' },
  'media',
  206,
)
assert.deepEqual(Buffer.from(await range.arrayBuffer()), audio.subarray(12, 56))
await send({ ...a, ...part(track), range: 'bytes=99999999-' }, 'media', 416)
const large = Buffer.concat([audio, ...Array(5).fill(audio.subarray(44))])
large.writeUInt32LE(large.length - 8, 4)
large.writeUInt32LE(large.length - 44, 40)
const big = await reserve('audio', large.length)
for (let i = 0; i < large.length; i += partSize)
  await send(
    { ...a, ...part(big, i) },
    'part',
    200,
    large.subarray(i, i + partSize),
  )
assert.deepEqual(
  Buffer.from(
    await (await send({ ...a, ...part(big) }, 'media', 200)).arrayBuffer(),
  ),
  large,
)
const draft = defaultDraft()
const item = draft.memories.items[0]
item.id = key
item.asset = { kind: 'stored', key }
draft.music.track = { kind: 'stored', key: track }
const create = { action: 'create', id: randomUUID(), draft, name: 'isolated' }
await send(b, 'gifts', 404, create)
await send(a, 'gifts', 200, create)
const copy = { ...create, id: randomUUID() }
await send(a, 'gifts', 200, copy)
const remove = { action: 'delete', id: create.id, revision: 1 }
await send(a, 'gifts', 200, remove)
draft.music.track.key = key
await send(a, 'gifts', 404, create)
draft.music.track.key = randomUUID()
await send(a, 'gifts', 404, create)
draft.music.track.key = track
const age = () =>
  pool.query("UPDATE wish_media SET touched_at=now()-interval '2 days'")
await age()
await collect(pool)
assert.ok(
  !existsSync(join(directory, big)) && !existsSync(join(directory, big + '-0')),
)
await send({ ...a, ...part(key) }, 'media', 200)
const wrong = structuredClone(create)
wrong.draft.memories.items[0].id = track
wrong.draft.memories.items[0].asset.key = track
wrong.draft.music.track = { kind: 'builtin', key: 'snow-box' }
await send(a, 'gifts', 404, wrong)
await send(b, 'gifts', 404, { action: 'save', id: copy.id, draft, revision: 1 })
await send(a, 'gifts', 200, { ...remove, id: copy.id })
await age()
const [race] = await Promise.all([
  fetch(origin + '/api/wishes?op=gifts', {
    method: 'POST',
    headers: { ...a, origin, 'content-type': 'application/json' },
    body: JSON.stringify(create),
  }),
  collect(pool),
])
assert.ok([200, 404].includes(race.status))
assert.equal(existsSync(join(directory, key)), race.ok)
if (race.ok) {
  await send(a, 'gifts', 200, remove)
  await age()
  await collect(pool)
}
assert.equal((await pool.query('SELECT * FROM wish_media')).rowCount, 0)
const pending = await reserve('photo', photo.length)
await send(a, 'logout', 200, {})
await send(a, 'reserve', 401, spec)
await send({ ...a, ...part(pending) }, 'part', 401, photo)
await send({ ...a, ...part(key) }, 'media', 401)
for (let i = 0; i < 40; i++) await send(b, 'reserve', 200, spec)
await send(b, 'reserve', 429, spec)
await pool.query(
  "UPDATE wish_media SET created_at=now()-interval '1 hour' WHERE owner_id=$1",
  [b['x-wishes-user']],
)
await pool.query('UPDATE wish_media SET bytes=15*1024*1024 WHERE owner_id=$1', [
  b['x-wishes-user'],
])
await send(b, 'reserve', 429, spec)
await pool.query(
  'UPDATE "session" SET "expiresAt"=now()-interval \'1 second\' WHERE id=$1',
  [b['x-wishes-session']],
)
await send(b, 'reserve', 401, spec)
await send({ ...b, ...part(key) }, 'media', 401)
await send({ ...b, ...part(key) }, 'part', 401, photo)
await pool.end()
writeFileSync(
  join(out, 'media.json'),
  JSON.stringify(
    { checks, race: race.status, large: large.length, time: new Date() },
    null,
    2,
  ),
)
console.log('Media checks', checks.length)
