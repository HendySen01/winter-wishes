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
  await upgrade.query(`INSERT INTO wish_publication(owner_id,request_id,source_id,revision,name,snapshot,digest)
    SELECT owner_id,gen_random_uuid(),id,revision,name,draft,'legacy' FROM wish_gift`)
  await upgrade.query(
    readFileSync('server/migrations/005_share_policy.sql', 'utf8'),
  )
  assert.equal(
    (
      await upgrade.query(`SELECT 1 FROM wish_share_policy JOIN wish_publication USING(owner_id,id)
    WHERE password_hash IS NULL AND opens_at IS NULL AND expires_at IS NULL AND digest='legacy'`)
    ).rowCount,
    1,
  )
  checks.push(
    '004 and 005 kept populated draft, two references and unrestricted legacy publication',
  )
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
// Exercise combined access rules on the same two private resources.
const iso = (ms: number) => new Date(Date.now() + ms).toISOString()
const policy = {
  password: randomUUID(),
  opensAt: iso(2400),
  expiresAt: iso(120000),
}
const command = { ...publish, requestId: randomUUID(), policy }
await post(
  { ...command, policy: { ...policy, expiresAt: policy.opensAt } },
  400,
)
await post(
  { ...command, policy: { ...policy, opensAt: null, expiresAt: iso(-100) } },
  400,
)
const locked = await post(command)
assert.deepEqual(await post(command), locked)
await post({ ...command, policy: { ...policy, password: randomUUID() } }, 409)
assert.ok(locked.protected && !JSON.stringify(locked).includes(policy.password))
const row = async () =>
  (await post({ action: 'list' })).find(
    (r: { id: string }) => r.id === locked.id,
  )
const guest = await grant(locked.id)
const unlock = { password: policy.password }
const wait = await (await send(guest, 'visit', 425, unlock)).json()
assert.deepEqual(Object.keys(wait).sort(), ['error', 'opensAt', 'serverTime'])
await send({ ...guest, ...part(track) }, 'sharedMedia', 425, {})
await send(guest, 'openGift', 425, {})
await pool.query(
  'SELECT pg_sleep(greatest(0,extract(epoch FROM ($1::timestamptz-clock_timestamp()))))',
  [policy.opensAt],
)
await send(guest, 'visit', 401, {})
await send({ ...guest, ...part(key) }, 'sharedMedia', 401, {})
await send(guest, 'openGift', 401, {})
const attempts = await Promise.all(
  Array.from({ length: 7 }, () =>
    send(guest, 'visit', [401, 429], { password: randomUUID() }),
  ),
)
assert.equal(attempts.filter((r) => r.status === 429).length, 2)
await send(guest, 'visit', 429, unlock)
await pool.query(
  "UPDATE wish_share_policy SET window_start=now()-interval '61 seconds' WHERE id=$1",
  [locked.id],
)
const access = async (password: string) => {
  const response = await send(guest, 'visit', 200, { password })
  assert.equal((await response.json()).content.card.message, 'First')
  return { ...guest, 'x-wishes-grant': response.headers.get('x-wishes-grant')! }
}
const ticket = await access(policy.password)
await send({ ...ticket, ...part(key) }, 'sharedMedia', 200, {})
assert.equal((await row()).openedAt, null)
await Promise.all(
  Array.from({ length: 8 }, () => send(ticket, 'openGift', 200, {})),
)
const opened = (await row()).openedAt
assert.ok(opened)
await send(ticket, 'openGift', 200, {})
assert.equal((await row()).openedAt, opened)
const change = {
  action: 'policy',
  id: locked.id,
  version: 1,
  policy: { ...policy, password: randomUUID() },
}
await post(change, 404, b)
await post(change)
await post(change, 409)
await send(ticket, 'openGift', 401, {})
await send({ ...ticket, ...part(track) }, 'sharedMedia', 401, {})
await send(guest, 'visit', 401, unlock)
const latest = await access(change.policy.password)
await send({ ...latest, ...part(track) }, 'sharedMedia', 200, {})
assert.equal((await row()).openedAt, opened)
const expiring = await post({
  ...command,
  requestId: randomUUID(),
  policy: { ...policy, expiresAt: iso(2000) },
})
const expGuest = await grant(expiring.id)
const expResponse = await send(expGuest, 'visit', 200, unlock)
const expTicket = {
  ...expGuest,
  'x-wishes-grant': expResponse.headers.get('x-wishes-grant')!,
}
await send({ ...expTicket, ...part(key) }, 'sharedMedia', 200, {})
await send(
  { ...latest, ...part(key), 'x-wishes-grant': expTicket['x-wishes-grant'] },
  'sharedMedia',
  401,
  {},
)
await pool.query(
  'SELECT pg_sleep(greatest(0,extract(epoch FROM ($1::timestamptz-clock_timestamp()))))',
  [expiring.expiresAt],
)
await send(expGuest, 'visit', 410, unlock)
await send(expTicket, 'openGift', 410, {})
await send({ ...expTicket, ...part(key) }, 'sharedMedia', 410, {})
await post({ action: 'link', id: expiring.id }, 404)
await age()
await Promise.all([
  collect(pool),
  post({ ...change, id: expiring.id }, 400),
  collect(pool),
])
assert.equal(
  (
    await pool.query(
      'SELECT 1 FROM wish_publication_media WHERE publication_id=$1',
      [expiring.id],
    )
  ).rowCount,
  0,
)
await send({ ...latest, ...part(key) }, 'sharedMedia', 200, {})
await post({ action: 'revoke', id: locked.id })
await send(latest, 'openGift', 404, {})
await send({ ...latest, ...part(track) }, 'sharedMedia', 404, {})
checks.push(
  'Combined real clock boundaries, 5/7 attempts, reset, 8 concurrent opens, rotation, cross-grant, expiry/cleanup race and revocation passed',
)
const extra = await post({ ...publish, requestId: randomUUID() })
assert.notEqual(extra.id, first.id)
const settings = {
  action: 'policy',
  id: extra.id,
  version: 1,
  policy: { opensAt: null, expiresAt: null, password: randomUUID() },
}
const extraGuest = await grant(extra.id)
await post(settings)
await send(extraGuest, 'visit', 401, {})
await post({
  ...settings,
  version: 2,
  policy: { opensAt: null, expiresAt: null },
})
await send(extraGuest, 'visit', 401, {})
const keep = await send(extraGuest, 'visit', 200, {
  password: settings.policy.password,
})
await post({
  ...settings,
  version: 3,
  policy: { opensAt: null, expiresAt: null, password: null },
})
await send(
  { ...extraGuest, 'x-wishes-grant': keep.headers.get('x-wishes-grant')! },
  'openGift',
  401,
  {},
)
await send(extraGuest, 'visit', 200, {})
await post({ action: 'revoke', id: extra.id })
checks.push(
  'Added password, kept hash on omitted password, explicit removal invalidated grant',
)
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
// A creator session cannot replace visitor credentials or extend the snapshot.
const linked = { ...a, ...h }
const issued = (await send(linked, 'visit', 200, {})).headers.get(
  'x-wishes-grant',
)!
const authenticated = { ...linked, 'x-wishes-grant': issued }
for (const op of ['visit', 'openGift', 'sharedMedia', 'respond'])
  await send({ ...a, ...part(key) }, op, 404, {})
for (const op of ['openGift', 'sharedMedia', 'respond']) {
  await send({ ...linked, ...part(key) }, op, 401, {})
  await send(
    { ...authenticated, ...part(key), 'x-wishes-grant': 'invalid' },
    op,
    401,
    {},
  )
}
await send({ ...authenticated, ...part(key) }, 'sharedMedia', 200, {})
await send({ ...authenticated, ...part(foreign) }, 'sharedMedia', 404, {})
await send({ ...authenticated, ...b, ...part(foreign) }, 'sharedMedia', 404, {})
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
const finalKey = await reserve('photo', photo.length)
await send({ ...a, ...part(finalKey) }, 'part', 200, photo)
const finalDraft = defaultDraft()
finalDraft.card = draft.card
finalDraft.memories.items = [
  {
    ...finalDraft.memories.items[0],
    id: finalKey,
    asset: { kind: 'stored', key: finalKey },
  },
]
const finalId = randomUUID()
await send(a, 'gifts', 200, {
  action: 'create',
  id: finalId,
  draft: finalDraft,
  name: 'Expiry',
})
const last = await post({
  action: 'publish',
  id: finalId,
  requestId: randomUUID(),
  revision: 1,
  policy: { opensAt: null, expiresAt: iso(60000) },
})
await send(a, 'gifts', 200, { action: 'delete', id: finalId, revision: 1 })
await age()
assert.equal(await collect(pool), 0)
await pool.query(
  'UPDATE wish_share_policy SET expires_at=clock_timestamp() WHERE id=$1',
  [last.id],
)
assert.equal(await collect(pool), 0)
assert.equal(
  (
    await pool.query(
      "SELECT 1 FROM wish_media WHERE id=$1 AND state='ready' AND touched_at>now()-interval '1 minute'",
      [finalKey],
    )
  ).rowCount,
  1,
)
await age()
assert.equal(await collect(pool), 1)
checks.push(
  'Last expired reference survived collection grace period and then released its photo',
)
await pool.end()
writeFileSync(
  join(out, 'publish.json'),
  JSON.stringify({ time: new Date(), checks }, null, 2),
)
console.log('Published snapshots and collection passed', checks.length)
