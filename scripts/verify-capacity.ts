import { Pool } from 'pg'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { defaultDraft } from '../src/draft/model'

const url = new URL(process.env.WW_TEST_DATABASE!)
const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
if (
  !out ||
  url.host !== '127.0.0.1:56494' ||
  process.env.BETTER_AUTH_URL !== origin
)
  throw Error('Isolated cluster only')
const db = new Pool({ connectionString: url.href })
const headers: Record<string, string> = {
  origin,
  'content-type': 'application/json',
}
const checks: string[] = []
async function call(op: string, body?: object, status = 200, h = headers) {
  const r = await fetch(origin + '/api/wishes?op=' + op, {
    method: body ? 'POST' : 'GET',
    headers: h,
    body: JSON.stringify(body),
  })
  assert.equal(r.status, status, op + ' ' + r.status)
  assert.match(r.headers.get('cache-control') ?? '', /no-store/)
  assert.equal(r.headers.get('cross-origin-resource-policy'), 'same-origin')
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
  assert.match(
    r.headers.get('content-security-policy') ?? '',
    /frame-ancestors 'none'/,
  )
  return r
}
try {
  const r = await call('register', {
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
  })
  headers.cookie = r.headers
    .getSetCookie()
    .find((c) => c.includes('session_token='))!
    .split(';')[0]
  await call('session', undefined, 403, {
    ...headers,
    origin: 'https://example.invalid',
  })
  const { id: owner, sessionId } = await (await call('session')).json()
  headers['x-wishes-user'] = owner
  headers['x-wishes-session'] = sessionId
  const draft = defaultDraft()
  draft.card.title = 'Winter'
  draft.card.message = 'Snow'
  const id = randomUUID(),
    create = { action: 'create', id, name: 'Snow', draft }
  await call('gifts', create)
  await db.query(
    "INSERT INTO wish_gift (owner_id,id,name,draft) SELECT $1,gen_random_uuid(),'Snow',$2 FROM generate_series(1,99)",
    [owner, draft],
  )
  await call('gifts', create)
  await call('gifts', { ...create, id: randomUUID() }, 429)
  checks.push('100 drafts with replay')
  const pub = { action: 'publish', id, revision: 1, requestId: randomUUID() }
  const key = (await (await call('publications', pub)).json()).id
  const { credential } = await (
    await call('publications', { action: 'link', id: key })
  ).json()
  const guest: Record<string, string> = {
    origin,
    authorization: 'Bearer ' + credential,
    'content-type': 'application/json',
  }
  guest['x-wishes-grant'] = (await call('visit', {}, 200, guest)).headers.get(
    'x-wishes-grant',
  )!
  await call('openGift', {}, 200, guest)
  await db.query(
    `INSERT INTO wish_publication(owner_id,id,request_id,source_id,name,snapshot,revision,digest,revoked_at)
 SELECT $1,gen_random_uuid(),gen_random_uuid(),$2,'Snow','{}',1,gen_random_uuid()::text,now() FROM generate_series(1,199)`,
    [owner, id],
  )
  await call('publications', pub)
  await call('publications', { ...pub, requestId: randomUUID() }, 429)
  checks.push('200 publications including revoked with replay')
  const note = {
    action: 'send',
    requestId: randomUUID(),
    kind: 'reply',
    body: 'Hello',
    signature: '',
    consent: false,
  }
  await call('respond', note, 200, guest)
  await db.query(
    `INSERT INTO wish_interaction(owner_id,publication_id,request_id,kind,signature,consent,state,created_at)
 SELECT $1,$2,gen_random_uuid(),'reply','',false,'deleted',now()-interval '1 hour' FROM generate_series(1,999)`,
    [owner, key],
  )
  await call('respond', note, 200, guest)
  await call('respond', { ...note, requestId: randomUUID() }, 429, guest)
  const inbox = await (await call('inbox', { action: 'inbox', id: key })).json()
  await call('inbox', { action: 'delete', id: key, seq: inbox.items[0].seq })
  await call('respond', note, 409, guest)
  await call('publications', { action: 'revoke', id: key })
  await call('gifts', { action: 'delete', id, revision: 1 })
  checks.push(
    '1000 incl deleted, replay then erase, replay refused, revoke and delete',
  )
  await db.query(
    "INSERT INTO wish_budget VALUES(now()-interval '1 day','old',1)",
  )
  // Seed both minutes so tests are stable at clock boundaries.
  await db.query(`INSERT INTO wish_budget SELECT date_trunc('minute',now())+interval '1 minute',bucket,used FROM wish_budget
 WHERE minute=date_trunc('minute',now()) ON CONFLICT DO NOTHING`)
  await db.query("UPDATE wish_budget SET used=1196 WHERE bucket<>'global'")
  await call('media', undefined, 400)
  const blocked = await call('session', undefined, 429, {
    ...headers,
    'x-vercel-forwarded-for': '192.0.2.1',
  })
  assert.equal(blocked.headers.get('retry-after'), '60')
  assert.equal(
    (await db.query("SELECT FROM wish_budget WHERE bucket='old'")).rowCount,
    0,
  )
  await db.query(
    "UPDATE wish_budget SET used=CASE WHEN bucket='global' THEN 5999 ELSE 1 END",
  )
  const statuses = await Promise.all(
    [1, 2, 3].map(
      async () =>
        (await fetch(origin + '/api/wishes?op=session', { headers })).status,
    ),
  )
  assert.deepEqual(statuses.sort(), [200, 429, 429])
  await db.query("UPDATE wish_budget SET minute=minute-interval '10 minutes'")
  await call('session')
  checks.push(
    'weighted IP, spoof header ignored locally, global concurrent last slot, expiry',
  )
  writeFileSync(
    join(out, 'capacity.json'),
    JSON.stringify({ time: new Date(), checks }, null, 2),
  )
  console.log(checks)
} finally {
  await db.end()
}
