import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'
import { collect } from '../server/collect'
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
  status: number | number[],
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
  assert.ok(
    [status].flat().includes(response.status),
    op + ' ' + response.status + ' expected ' + status,
  )
  assert.match(response.headers.get('x-robots-tag') ?? '', /noindex/)
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  checks.push(op + ' ' + response.status)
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

await send({ ...a, ...part(key) }, 'part', 200, photo)
await send({ ...a, ...part(track) }, 'part', 200, audio)
const id = randomUUID()
const draft = defaultDraft()
const publish = { action: 'publish', id, revision: 1, requestId: randomUUID() }
const post = async (
  body: unknown,
  status = 200,
  headers: Record<string, string> = a,
) => (await send(headers, 'publications', status, body)).json()
const grant = async (id: string) => ({
  authorization: 'Bearer ' + (await post({ action: 'link', id })).credential,
})
const age = () =>
  pool.query("UPDATE wish_media SET touched_at=now()-interval '2 days'")
await send(a, 'gifts', 200, { action: 'create', id, name: 'Snow', draft })
await post(publish, 422)
draft.card.title = 'Snow'
draft.card.message = 'First'
draft.music.track = { kind: 'session', key: 'a'.repeat(32) }
await send(a, 'gifts', 200, { action: 'save', id, revision: 1, draft })
await post({ ...publish, revision: 2 }, 422)
draft.music.track = { kind: 'stored', key: track }
draft.memories.items = [
  { ...draft.memories.items[0], id: key, asset: { kind: 'stored', key } },
]
await send(a, 'gifts', 200, { action: 'save', id, revision: 2, draft })
// Apply the additive migration with live 001–003 rows in a temporary schema.
const upgrade = await pool.connect()
try {
  await upgrade.query('BEGIN')
  await upgrade.query('CREATE SCHEMA upgrade_test')
  await upgrade.query('SET LOCAL search_path=upgrade_test,public')
  for (const file of ['001_gifts', '002_sign_out', '003_media']) {
    await upgrade.query(
      readFileSync('server/migrations/' + file + '.sql', 'utf8'),
    )
  }
  for (const table of ['wish_gift', 'wish_media', 'wish_gift_media']) {
    await upgrade.query(
      'INSERT INTO ' + table + ' SELECT * FROM public.' + table,
    )
  }
  await upgrade.query(
    readFileSync('server/migrations/004_publications.sql', 'utf8'),
  )
  assert.deepEqual(
    (await upgrade.query('SELECT draft FROM wish_gift')).rows[0].draft,
    draft,
  )
  assert.equal(
    (await upgrade.query('SELECT * FROM wish_gift_media')).rowCount,
    2,
  )
  checks.push('004 kept populated draft and two references')
} finally {
  await upgrade.query('ROLLBACK')
  upgrade.release()
}
await post(publish, 409)
publish.revision = 3
await pool.query(
  "UPDATE wish_gift SET draft=jsonb_set(draft,'{art,version}','999') WHERE id=$1",
  [id],
)
await send(a, 'gifts', 410, { action: 'open', id })
assert.equal((await post(publish, 422)).error, 'unsupported')
await pool.query('UPDATE wish_gift SET draft=$1 WHERE id=$2', [draft, id])
await send(a, 'gifts', 200, { action: 'open', id })
await pool.query("UPDATE wish_media SET state='failed' WHERE id=$1", [key])
assert.equal((await post(publish, 422)).error, 'mediaMissing')
await pool.query("UPDATE wish_media SET state='ready' WHERE id=$1", [key])
await post(publish, 404, b)
await post(publish, 401, {})
await pool.query(
  "CREATE FUNCTION interrupt_publish() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test rollback'; END; $$",
)
await pool.query(
  'CREATE TRIGGER simulate BEFORE INSERT ON wish_publication_media FOR EACH ROW EXECUTE FUNCTION interrupt_publish()',
)
await post(publish, 503)
assert.equal((await post({ action: 'list' })).length, 0)
await pool.query('DROP TRIGGER simulate ON wish_publication_media')
await age()
const [first, replay] = await Promise.all([
  post(publish),
  post(publish),
  collect(pool),
])
assert.deepEqual(first, replay)
assert.equal((await post({ action: 'list' })).length, 1)
await post({ ...publish, revision: 4 }, 409)
const extra = await post({ ...publish, requestId: randomUUID() })
assert.notEqual(extra.id, first.id)
await post({ action: 'revoke', id: extra.id })
const h = await grant(first.id)
const before = await (await send(h, 'visit', 200, {})).json()
assert.deepEqual(Object.keys(before).sort(), [
  'assets',
  'content',
  'snapshotId',
  'sourceRevision',
])
assert.equal(before.content.music.track.version, 1)
await send(h, 'gifts', 401, { action: 'open', id })
await send({ authorization: 'Bearer ' + first.id }, 'visit', 404, {})
await send({ authorization: 'Bearer ' + 'A'.repeat(43) }, 'visit', 404, {})
await send({ ...h, origin: 'https://example.invalid' }, 'visit', 403, {})
await post({ action: 'link', id: first.id }, 404, b)
await post({ action: 'revoke', id: first.id }, 404, b)
const foreign = (
  await (
    await send(b, 'reserve', 200, { kind: 'photo', bytes: photo.length })
  ).json()
).key
await send({ ...b, ...part(foreign) }, 'part', 200, photo)
await send({ ...h, ...part(foreign) }, 'sharedMedia', 404, {})
draft.card.message = 'Second'
draft.memories.items = []
await send(a, 'gifts', 200, { action: 'save', id, revision: 3, draft })
const second = await post({ ...publish, requestId: randomUUID(), revision: 4 })
assert.notEqual(first.id, second.id)
const other = await grant(second.id)
await send({ ...other, ...part(key) }, 'sharedMedia', 404, {})
await send(a, 'gifts', 200, { action: 'rename', id, revision: 4, name: 'New' })
await send(a, 'gifts', 200, { action: 'delete', id, revision: 5 })
assert.deepEqual(await post(publish), first)
await age()
await collect(pool)
assert.deepEqual(await (await send(h, 'visit', 200, {})).json(), before)
assert.equal(
  (await (await send(other, 'visit', 200, {})).json()).content.card.message,
  'Second',
)
await send({ ...h, ...part(key) }, 'sharedMedia', 200, {})
await send(
  { ...h, ...part(track), range: 'bytes=3-87' },
  'sharedMedia',
  206,
  {},
)
const revoke = { action: 'revoke', id: first.id }
await Promise.all([post(revoke), collect(pool), post(revoke)])
await send(h, 'visit', 404, {})
await send({ ...h, ...part(track) }, 'sharedMedia', 404, {})
await post({ action: 'link', id: first.id }, 404)
assert.ok((await post(publish)).revokedAt)
await age()
assert.equal(await collect(pool), 1)
await send({ ...other, ...part(track) }, 'sharedMedia', 200, {})
await pool.query(
  "UPDATE wish_publication SET snapshot=jsonb_set(snapshot,'{content,art,version}','999') WHERE id=$1",
  [second.id],
)
await send(other, 'visit', 410, {})
await post({ action: 'revoke', id: second.id })
await age()
assert.equal(await collect(pool), 1)
// Either serialized ordering is valid. A committed publication pins its media.
for (const action of ['save', 'delete']) {
  const resource = await reserve('photo', photo.length)
  await send({ ...a, ...part(resource) }, 'part', 200, photo)
  const source = randomUUID()
  const initial = defaultDraft()
  initial.card = draft.card
  initial.memories.items = [
    {
      ...initial.memories.items[0],
      id: resource,
      asset: { kind: 'stored', key: resource },
    },
  ]
  await send(a, 'gifts', 200, {
    action: 'create',
    id: source,
    name: 'Race',
    draft: initial,
  })
  await age()
  const [result] = await Promise.all([
    send(a, 'publications', [200, action === 'save' ? 409 : 404], {
      action: 'publish',
      id: source,
      revision: 1,
      requestId: randomUUID(),
    }),
    send(a, 'gifts', 200, {
      action,
      id: source,
      revision: 1,
      ...(action === 'save' ? { draft: defaultDraft() } : {}),
    }),
    collect(pool),
  ])
  checks.push('publish vs ' + action + ' and collection ' + result.status)
  await age()
  assert.equal(await collect(pool), result.ok ? 0 : 1)
  if (result.ok) {
    const published = (await result.json()).id
    await send(
      { ...(await grant(published)), ...part(resource) },
      'sharedMedia',
      200,
      {},
    )
    await post({ action: 'revoke', id: published })
    await age()
    assert.equal(await collect(pool), 1)
  }
}
await pool.end()
writeFileSync(
  join(out, 'publish.json'),
  JSON.stringify({ time: new Date(), checks }, null, 2),
)
console.log('Published snapshots and collection passed', checks.length)
