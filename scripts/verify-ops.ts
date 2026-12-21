import assert from 'node:assert/strict'
import { generateKeyPairSync, randomUUID, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import {
  writeFile,
  readFile,
  readdir,
  mkdir,
  rename,
  rmdir,
} from 'node:fs/promises'
import { join } from 'node:path'
import { Pool } from 'pg'
import { chromium, type Page } from 'playwright-core'
import sharp from 'sharp'
import { defaultDraft } from '../src/draft/model'
import { prepareMedia } from '../server/media'
import { capture, encrypt, decrypt, digest } from './ops/archive'
import { exclusive, sweep, erase } from './ops/maintenance'
import { manualBackup } from './ops/manual-backup'
import { restore } from './ops/restore'

const url = new URL(process.env.WW_TEST_DATABASE!)
const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!,
  dir = process.env.WISH_MEDIA_DIR!
assert(
  out &&
    dir &&
    !process.env.VERCEL &&
    process.env.BETTER_AUTH_URL === origin &&
    url.host === '127.0.0.1:56494' &&
    url.username === 'tester' &&
    url.pathname === '/postgres',
)
const pool = new Pool({ connectionString: url.href })
const checks: string[] = []
async function pass(message: string) {
  checks.push(message)
  console.log(message)
  await writeFile(
    join(out, 'ops.json'),
    JSON.stringify(
      {
        utc: new Date(),
        assets: await readdir('dist/assets').then((a) =>
          a.filter((n) => n.endsWith('.js')),
        ),
        checks,
      },
      null,
      2,
    ),
  )
}
async function send(
  headers: Record<string, string>,
  op: string,
  body?: unknown,
  expected: number | null = 200,
) {
  const binary = Buffer.isBuffer(body)
  const r = await fetch(origin + '/api/wishes?op=' + op, {
    headers: {
      origin,
      'content-type': binary ? 'application/octet-stream' : 'application/json',
      ...headers,
    },
    method: body ? 'POST' : 'GET',
    body: binary ? new Uint8Array(body) : JSON.stringify(body),
  })
  if (expected !== null) assert.equal(r.status, expected, op + ' ' + r.status)
  assert.match(r.headers.get('cache-control') ?? '', /no-store/)
  return r
}
async function account(
  credentials = {
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
  },
) {
  const r = await send({}, 'register', credentials)
  const cookie = r.headers
    .getSetCookie()
    .find((c) => c.includes('session_token='))!
    .split(';')[0]
  const { id, sessionId } = await (await send({ cookie }, 'session')).json()
  return {
    cookie,
    'x-wishes-user': String(id),
    'x-wishes-session': String(sessionId),
  }
}
async function notice(p: Page, selector: string, language: string) {
  const link = p.locator(selector + ' .privacy-link')
  const popup = p.waitForEvent('popup')
  await link.click()
  const page = await popup
  await page.waitForSelector('#' + language + ' h1')
  const noticeText = await page.locator('#' + language).innerText()
  assert.doesNotMatch(noticeText, /GitHub|Actions/)
  assert.match(
    noticeText,
    language === 'zh' ? /手动加密备份/ : /manually backs up/,
  )
  assert.equal(page.url(), origin + '/privacy.html#' + language)
  assert.equal(
    await page
      .locator('#' + language + ' a[href="mailto:hendysen12@gmail.com"]')
      .count(),
    1,
  )
  assert(
    await page.evaluate(
      () =>
        !document.referrer &&
        !window.opener &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  )
  await page.screenshot({ path: join(out, 'notice-' + language + '.png') })
  await page.close()
  await p.bringToFront()
}
const password = randomUUID()
async function browserCheck(link: string) {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROME_PATH ??
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
  })
  const errors: string[] = []
  try {
    for (const [width, height, locale] of [
      [1440, 900, 'zh-CN'],
      [390, 844, 'en-US'],
      [667, 375, 'en-US'],
    ] as const) {
      const p = await browser.newPage({
        locale,
        viewport: { width, height },
        hasTouch: true,
      })
      p.setDefaultTimeout(12000)
      p.on('pageerror', (e) => errors.push(e.name))
      if (width === 1440) {
        await p.goto(origin)
        await p.locator('.cloud-entry:visible').click()
        await notice(p, '.library', 'zh')
        await p.locator('.library header button').click()
      }
      await p.goto(link)
      await p.waitForSelector('input[type=password]')
      await notice(p, 'body', locale.slice(0, 2))
      if (width === 390) {
        await p.fill('input[type=password]', randomUUID())
        await p.click('form button')
        await p.getByText('Incorrect password. Try again.').waitFor()
      }
      await p.fill('input[type=password]', password)
      await p.click('form button')
      await p.waitForSelector('#disclosure')
      await p.screenshot({ path: join(out, 'gate-' + width + '.png') })
      await notice(p, '#disclosure', locale.slice(0, 2))
      await p.tap('.gift-envelope')
      await p.waitForSelector('.gift-gate', { state: 'detached' })
      if (width === 390) {
        await p
          .getByRole('button', { name: 'Read the letter', exact: true })
          .first()
          .click()
        await p.locator('[data-kind=reply]').click()
        await notice(p, '.scope', 'en')
      }
      await p.close()
    }
    assert.equal(errors.length, 0)
    await pass(
      'Chrome ' +
        browser.version() +
        ' creator, guest, response notice, no opener/referrer, 1440/390/667, open after return',
    )
  } finally {
    await browser.close()
  }
}
const client = await pool.connect()
// Confirm that each request actually reached its barrier before advancing.
async function blocked(count: number, event: 'advisory' | 'transactionid') {
  for (let i = 0; i < 200; i++) {
    const result = await pool.query(
      'SELECT 1 FROM pg_locks WHERE NOT granted AND locktype=$1',
      [event],
    )
    if (result.rowCount === count) return
    await delay(20)
  }
  throw Error('Did not reach ' + event + ' barrier')
}
try {
  const credentials = {
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
  }
  const a = await account(credentials),
    b = await account(),
    owner = a['x-wishes-user']
  const photo = await sharp({
    create: { width: 48, height: 48, channels: 3, background: '#335588' },
  })
    .webp()
    .toBuffer()
  const { key } = await (
    await send(a, 'reserve', { kind: 'photo', bytes: photo.length })
  ).json()
  await send({ ...a, 'x-media-id': key, 'x-media-offset': '0' }, 'part', photo)
  const draft = defaultDraft(),
    id = randomUUID()
  draft.card.title = 'First snow'
  draft.card.message = 'Synthetic winter ' + randomUUID()
  draft.memories.items = [
    { ...draft.memories.items[0], id: key, asset: { kind: 'stored', key } },
  ]
  await send(a, 'gifts', { action: 'create', id, name: 'Snow', draft })
  const row = await (
    await send(a, 'publications', {
      action: 'publish',
      id,
      revision: 1,
      requestId: randomUUID(),
      policy: { opensAt: null, expiresAt: null, password },
    })
  ).json()
  const getLink = { action: 'link', id: row.id }
  await send(b, 'publications', getLink, 404)
  const { credential } = await (await send(a, 'publications', getLink)).json()
  const guest = { authorization: 'Bearer ' + credential }
  const visit = await send(guest, 'visit', { password })
  const access = {
    ...guest,
    'x-wishes-grant': visit.headers.get('x-wishes-grant')!,
  }
  await send(access, 'openGift', {})
  await send(access, 'respond', {
    action: 'send',
    kind: 'reply',
    signature: '',
    body: randomUUID(),
    requestId: randomUUID(),
    consent: false,
  })
  await pass(
    'Synthetic accounts, stored photo, publication, cross-owner denial, guest reply',
  )
  const other = await pool.connect()
  try {
    await exclusive(client, () =>
      assert.rejects(
        exclusive(other, async () => {}),
        /already running/,
      ),
    )
  } finally {
    other.release()
  }
  const read = (k: string) => readFile(join(dir, k))
  const backup = () =>
    exclusive(client, () => capture(client, 'drill', read, () => readdir(dir)))
  await assert.rejects(capture(client, 'drill', read, async () => []))
  await assert.rejects(
    capture(client, 'drill', read, async () => [key, 'unknown']),
  )
  const data = await backup()
  assert.equal(data.rows.session, '[]')
  assert.equal(data.rows.verification, '[]')
  if (process.env.WW_DRILL_PUBLIC_KEY) {
    assert.equal(data.source, 'drill')
    const remote = await encrypt(data, process.env.WW_DRILL_PUBLIC_KEY)
    await writeFile(join(out, 'synthetic.jwe'), remote, { flag: 'wx' })
    await pass('Synthetic transfer ' + data.at + ' SHA256 ' + digest(remote))
  }
  const keys = () =>
    generateKeyPairSync('rsa', {
      modulusLength: 3072,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    })
  const pair = keys()
  const target = dir + '-backup.jwe'
  const size = (await read(key)).length
  const save = (files = [{ key, size }], hasMore = false, file = target) =>
    manualBackup(
      client,
      'drill',
      read,
      async () => ({ files, hasMore }),
      pair.publicKey,
      file,
    )
  await assert.rejects(save(undefined, true))
  await assert.rejects(save([{ key, size: size + 1 }]))
  await assert.rejects(save([{ key, size: 24 * 1024 ** 2 + 1 }]))
  await assert.rejects(
    save(Array.from({ length: 81 }, () => ({ key: randomUUID(), size: 1 }))),
  )
  await assert.rejects(save(undefined, false, join(out, 'forbidden.jwe')))
  const receipt = await save()
  assert.equal(receipt.objects, 1)
  await assert.rejects(save(), { code: 'EEXIST' })
  const sealed = await readFile(target, 'utf8')
  const hash = receipt.sha256
  assert.equal(digest(sealed), hash)
  await pass(
    'Manual encrypted file readback, incomplete or oversized inventory, length mismatch, repository output and overwrite refused',
  )
  assert(!sealed.includes(draft.card.message))
  await assert.rejects(decrypt(sealed, hash, keys().privateKey))
  await assert.rejects(decrypt(sealed, '0'.repeat(64), pair.privateKey))
  const corrupt =
    sealed.slice(0, -10) +
    (sealed.at(-10) === 'a' ? 'b' : 'a') +
    sealed.slice(-9)
  await assert.rejects(decrypt(corrupt, digest(corrupt), pair.privateKey))
  await pass(
    'Contention, missing and stray objects, untrusted digest, wrong key and corrupt JWE refused',
  )
  await browserCheck(origin + '/?shared#gift=' + credential)
  const withdraw = () =>
    exclusive(client, () => erase(client, owner, 'withdraw'))
  const finish = () => exclusive(client, () => erase(client, owner, 'finish'))
  await assert.rejects(finish())
  await client.query(
    `ALTER TABLE public."user" ADD CONSTRAINT retry CHECK (name<>'Removed')`,
  )
  await assert.rejects(withdraw(), { code: '23514' })
  await send(a, 'publications', getLink)
  await client.query('ALTER TABLE public."user" DROP CONSTRAINT retry')
  const inFlight = await prepareMedia(
    client,
    owner,
    new Request(origin, {
      headers: { 'x-media-id': key },
    }),
    row.id,
  )
  assert(typeof inFlight === 'function')
  const pending = await (
    await send(a, 'reserve', { kind: 'photo', bytes: photo.length })
  ).json()
  // An authenticated writer may already be past getSession. A concurrent
  // login may also have verified the password before inserting its session.
  await client.query(`CREATE FUNCTION hold_insert() RETURNS trigger AS $$
    BEGIN PERFORM pg_advisory_xact_lock(TG_ARGV[0]::bigint); RETURN NEW; END;
    $$ LANGUAGE plpgsql;
    CREATE TRIGGER hold_login BEFORE INSERT ON "session" FOR EACH ROW EXECUTE FUNCTION hold_insert('81');
    CREATE TRIGGER hold_reply BEFORE INSERT ON wish_interaction FOR EACH ROW EXECUTE FUNCTION hold_insert('82')`)
  await client.query(
    'SELECT pg_advisory_lock(hashtextextended($1,503)),pg_advisory_lock(81)',
    [owner],
  )
  const gate = await pool.connect()
  try {
    await gate.query('SELECT pg_advisory_lock(82)')
    const late = Promise.all([
      send(
        a,
        'gifts',
        {
          action: 'create',
          id: randomUUID(),
          name: 'Late',
          draft: defaultDraft(),
        },
        null,
      ),
      send(a, 'reserve', { kind: 'photo', bytes: photo.length }, null),
      send(
        { ...a, 'x-media-id': pending.key, 'x-media-offset': '0' },
        'part',
        photo,
        null,
      ),
      send({}, 'login', credentials, null),
    ])
    const reply = send(
      access,
      'respond',
      {
        action: 'send',
        kind: 'reply',
        signature: '',
        body: randomUUID(),
        requestId: randomUUID(),
        consent: false,
      },
      null,
    )
    await blocked(5, 'advisory')
    const withdrawing = withdraw()
    await blocked(1, 'transactionid')
    await gate.query('SELECT pg_advisory_unlock(82)')
    assert.equal((await reply).status, 200)
    assert.equal(await withdrawing, 'withdrawn')
    await client.query('SELECT pg_advisory_unlock_all()')
    const responses = await late
    const statuses = responses.map((r) => r.status)
    await pass(
      'Post-withdrawal create, reserve, part and login statuses ' +
        statuses.join('/'),
    )
    assert.deepEqual(statuses, [503, 503, 404, 503])
    assert.equal(responses[3].headers.has('set-cookie'), false)
    for (const table of ['wish_gift', 'wish_interaction', 'wish_media'])
      assert.equal(
        (
          await client.query('SELECT 1 FROM ' + table + ' WHERE owner_id=$1', [
            owner,
          ])
        ).rowCount,
        0,
      )
    for (const table of ['session', 'account'])
      assert.equal(
        (
          await client.query(
            'SELECT 1 FROM "' + table + '" WHERE "userId"=$1',
            [owner],
          )
        ).rowCount,
        0,
      )
    await pass(
      'Concurrent guest reply committed before erasure and cleared, stale writes and login refused',
    )
  } finally {
    gate.release(true)
  }
  assert.equal(await withdraw(), 'withdrawn')
  assert.equal((await inFlight()).status, 200)
  await pass('Authorized read prepared before withdrawal can still complete')
  await send(a, 'session', undefined, 401)
  await send({ ...a, 'x-media-id': key }, 'media', undefined, 401)
  await send(access, 'respond', { action: 'read' }, 404)
  await send(guest, 'visit', {}, 404)
  await send(
    { ...access, 'x-media-id': key, 'x-media-offset': '0' },
    'sharedMedia',
    {},
    404,
  )
  await send(b, 'session')
  const replacement = await account(credentials)
  assert.notEqual(replacement['x-wishes-user'], owner)
  await send(replacement, 'publications', getLink, 404)
  await assert.rejects(finish())
  assert.equal((await backup()).objects.length, 0)
  const gc = () => exclusive(client, () => sweep(client))
  assert.equal((await gc()).removed, 0)
  await read(key)
  await client.query(
    "UPDATE wish_media SET touched_at=now()-interval '25 hours' - CASE WHEN id=$1 THEN interval '1 minute' ELSE interval '0' END WHERE id IN ($1,$2)",
    [key, pending.key],
  )
  const file = join(dir, key)
  await rename(file, file + '.hold')
  await mkdir(file)
  await assert.rejects(gc())
  await assert.rejects(finish())
  await rmdir(file)
  await rename(file + '.hold', file)
  const report = await gc()
  assert(
    report.removed === 2 &&
      report.before.pending === 2 &&
      !report.after.pending,
  )
  assert.equal((await readdir(dir)).length, 0)
  assert.equal(await finish(), 'removed')
  assert.equal(await finish(), 'absent')
  await send(replacement, 'session')
  await send(b, 'session')
  await pass(
    'Withdrawal rollback and retry, session/link/media refused, protected 24h, simulated +25h GC failure and retry, finish isolated',
  )
  const start = Date.now()
  const recovered = await decrypt(sealed, hash, pair.privateKey)
  assert.equal(recovered.at, receipt.at)
  await assert.rejects(restore(client, recovered, dir + '-unsafe'))
  await client.query('CREATE DATABASE ww_restore_drill')
  const dest = new URL('/ww_restore_drill', url)
  execFileSync(process.execPath, ['--import', 'tsx', 'server/migrate.ts'], {
    env: {
      ...process.env,
      BETTER_AUTH_SECRET: randomBytes(40).toString('hex'),
      DATABASE_URL_DIRECT: dest.href,
    },
    stdio: 'ignore',
  })
  const recovery = new Pool({ connectionString: dest.href })
  const c = await recovery.connect()
  try {
    const result = await restore(c, recovered, dir + '-recovery')
    assert.equal(result.objects, 1)
    await assert.rejects(restore(c, recovered, dir + '-repeat'))
    for (const query of [
      'SELECT FROM "session"',
      'SELECT FROM wish_publication WHERE revoked_at IS NULL',
      'SELECT FROM wish_publication_media',
    ])
      assert.equal((await c.query(query)).rowCount, 0)
    assert.equal((await c.query('SELECT FROM wish_interaction')).rowCount, 1)
    process.env.WISH_MEDIA_DIR = dir + '-recovery'
    assert.equal(await erase(c, owner, 'withdraw'), 'withdrawn')
    await c.query("UPDATE wish_media SET touched_at=now()-interval '25 hours'")
    await sweep(c)
    assert.equal(await erase(c, owner, 'finish'), 'removed')
    assert.equal((await readdir(dir + '-recovery')).length, 0)
    assert.equal(
      (await c.query('SELECT FROM "user" WHERE id=$1', [b['x-wishes-user']]))
        .rowCount,
      1,
    )
    await pass(
      'Local drill only, PG18 migrated fresh, ' +
        result.tables +
        ' tables, digest readback, quarantine, nonempty refused, deletion replay. Point age at start ' +
        (start - Date.parse(receipt.at)) +
        ' ms, elapsed ' +
        (Date.now() - start) +
        ' ms excluding real protection wait',
    )
  } finally {
    c.release(true)
    await recovery.end()
  }
} finally {
  client.release(true)
  await pool.end()
}
