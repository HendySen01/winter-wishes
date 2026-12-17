import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'
import { defaultDraft, selectTemplate } from '../src/draft/model'
import type { Creator, CloudGift } from '../src/draft/cloud'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE
if (!out || process.env.BETTER_AUTH_URL !== origin)
  throw Error('Use an isolated local preview')
const checks: string[] = []
function client() {
  let cookie = '',
    sessionId = '',
    user = ''
  async function call<T = unknown>(
    op: string,
    body: unknown,
    status: number,
    source = origin,
  ): Promise<T> {
    const response = await fetch(origin + '/api/wishes?op=' + op, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie,
        'x-wishes-user': user,
        'x-wishes-session': sessionId,
        origin: source,
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const label = op === 'gifts' ? (body as { action: string }).action : op
    const data = await response.json()
    assert.equal(
      response.status,
      status,
      label + ' got ' + response.status + ' ' + (data.error ?? ''),
    )
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    if (op === 'register' || op === 'login') {
      if (response.ok) {
        const value = response.headers
          .getSetCookie()
          .find((c) => c.includes('session_token='))
        assert.ok(
          value && value.includes('HttpOnly') && /SameSite=Lax/i.test(value),
        )
        assert.deepEqual(data, { ok: true })
        cookie = value.split(';')[0]
      }
    }
    if (op === 'logout') assert.ok(!response.headers.has('set-cookie'))
    if (op === 'session' && response.ok) {
      user = data.id
      sessionId = data.sessionId
    }
    checks.push(label + ' ' + status)
    return data
  }
  return {
    call,
    gift: (body: unknown, status = 200) =>
      call<CloudGift>('gifts', body, status),
    mismatch: () => {
      user = 'stale'
    },
    changeSession: () => {
      sessionId = 'previous'
    },
  }
}
const a = client(),
  b = client()
const account = () => ({
  email: randomUUID() + '@example.invalid',
  password: randomUUID(),
})
const first = account()
await a.call('session', null, 401)
await a.gift({ action: 'list' }, 401)
await a.call('register', first, 403, 'https://example.invalid')
await a.call('register', { ...first, password: 'weak' }, 400)
await a.call('register', first, 200)
const owner = await a.call<Creator>('session', null, 200)
await b.call('register', account(), 200)
assert.notEqual((await b.call<Creator>('session', null, 200)).id, owner.id)
const draft = selectTemplate(defaultDraft(), 'heart-of-light')
Object.assign(draft.show, {
  poetry: true,
  director: true,
  poem: '冬夜',
  topper: 'none',
})
Object.assign(draft.show.magic, { gift: true, blessing: '雪' })
draft.music.rhythm = true
draft.memories.items = [...draft.memories.items].reverse()
const id = randomUUID()
const create = { action: 'create', id, draft, name: 'First' }
await a.gift({ ...create, ownerId: owner.id }, 400)
await a.gift({ ...create, name: 'x'.repeat(81) }, 400)
for (const name of ['🎄'.repeat(81), ' ', '', 'A\tB'])
  await a.gift({ ...create, name }, 400)
assert.equal(
  (await a.gift({ ...create, id: randomUUID(), name: '🎄'.repeat(80) })).name,
  '🎄'.repeat(80),
)
await a.gift({ ...create, name: 'x'.repeat(65536) }, 413)
for (const bad of [
  { version: 99 },
  { art: { ...draft.art, version: 99 } },
  { quality: 'lite' },
  { card: { ...draft.card, message: '雪'.repeat(801) } },
  { music: { ...draft.music, track: { kind: 'session', key: 'blob:fake' } } },
  {
    memories: {
      ...draft.memories,
      items: [draft.memories.items[0], draft.memories.items[0]],
    },
  },
]) {
  await a.gift({ ...create, draft: { ...draft, ...bad } }, 400)
}
assert.deepEqual((await a.gift(create)).draft, draft)
assert.equal((await a.gift(create)).revision, 1)
const open = { action: 'open', id }
const save = { action: 'save', id, draft, revision: 1 }
const rename = { action: 'rename', id, name: 'Second', revision: 1 }
const remove = { action: 'delete', id, revision: 1 }
for (const cmd of [open, save, rename, remove]) await b.gift(cmd, 404)
await b.call('gifts', save, 403, 'https://example.invalid')
await b.call('logout', {}, 403, 'https://example.invalid')
await b.gift({ ...save, ownerId: owner.id }, 400)
assert.deepEqual(await b.gift({ action: 'list' }), [])
b.mismatch()
await b.gift(create, 403)
await b.call('logout', {}, 403)
await b.call('session', null, 200)
b.changeSession()
await b.call('logout', {}, 403)
await b.call('session', null, 200)
const attempts = await Promise.allSettled([a.gift(save), a.gift(rename)])
assert.equal(attempts.filter((r) => r.status === 'fulfilled').length, 1)
assert.ok(
  attempts.some(
    (r) => r.status === 'rejected' && r.reason.message.includes('409 conflict'),
  ),
)
await a.gift(remove, 409)
assert.equal((await a.gift(open)).revision, 2)
await a.call('logout', {}, 200)
await a.gift(open, 401)
assert.equal(
  (await a.call<{ error: string }>('session', null, 401)).error,
  'signedOut',
)
await a.call('login', first, 200)
assert.equal((await a.call<Creator>('session', null, 200)).id, owner.id)
assert.deepEqual((await a.gift(open)).draft, draft)
await a.gift({ ...remove, revision: 2 })
await a.gift(open, 404)
const isolated = new URL(process.env.WW_TEST_DATABASE!)
assert.equal(isolated.host, '127.0.0.1:56494')
const db = new Pool({ connectionString: isolated.href })
try {
  const accountRow = await db.query(
    'SELECT password FROM account WHERE "userId"=$1',
    [owner.id],
  )
  assert.ok(
    accountRow.rows[0].password &&
      accountRow.rows[0].password !== first.password,
  )
  const expired = await db.query(
    'UPDATE session SET "expiresAt"=now()-interval \'1 minute\' WHERE "userId"=$1',
    [owner.id],
  )
  assert.equal(expired.rowCount, 1)
  assert.equal(
    (await a.call<{ error: string }>('session', null, 401)).error,
    'expired',
  )
  await a.gift({ action: 'list' }, 401)
} finally {
  await db.end()
}
for (let i = 0; i < 7; i++) await a.call('login', account(), 401)
await a.call('login', account(), 429)
writeFileSync(
  join(out, 'api.json'),
  JSON.stringify(
    { checks, race: 'one update, one conflict', finished: new Date() },
    null,
    2,
  ),
)
console.log('API passed', checks.length)
