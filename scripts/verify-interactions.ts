import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Pool } from 'pg'
import { chromium, type Page } from 'playwright-core'
import { defaultDraft, defaultScene } from '../src/draft/model'
import { normalizeArt } from '../src/art/templates'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
const url = new URL(process.env.WW_TEST_DATABASE!)
if (
  !out ||
  process.env.BETTER_AUTH_URL !== origin ||
  url.host !== '127.0.0.1:56494'
)
  throw Error('Isolated preview only')
const db = new Pool({ connectionString: url.href })
const checks: string[] = [],
  errors: string[] = [],
  browsers: string[] = []
const requests: string[] = []
function pass(message: string) {
  console.log(message)
  checks.push(message)
  writeFileSync(
    join(out, 'interactions.json'),
    JSON.stringify(
      {
        time: new Date(),
        assets: readdirSync('dist/assets').filter((n) => n.endsWith('.js')),
        browsers,
        checks,
        errors,
        requests,
      },
      null,
      2,
    ),
  )
}
type Headers = Record<string, string>
async function send(
  headers: Headers,
  op: string,
  body?: unknown,
  status: number | number[] = 200,
) {
  const response = await fetch(origin + '/api/wishes?op=' + op, {
    headers: { origin, 'content-type': 'application/json', ...headers },
    method: body ? 'POST' : 'GET',
    body: JSON.stringify(body),
  })
  requests.push(op + ' ' + response.status)
  assert.ok(
    [status].flat().includes(response.status),
    op + ' ' + response.status + ' expected ' + status,
  )
  assert.match(response.headers.get('cache-control') ?? '', /no-store/)
  return response
}
async function account() {
  const response = await send({}, 'register', {
    email: randomUUID() + '@example.invalid',
    password: randomUUID(),
  })
  const cookie = response.headers
    .getSetCookie()
    .find((c) => c.includes('session_token='))!
    .split(';')[0]
  const { id, sessionId } = await (await send({ cookie }, 'session')).json()
  return { cookie, 'x-wishes-user': id, 'x-wishes-session': sessionId }
}
const a = await account(),
  b = await account()
const publish = async (
  name: string,
  template = 'crystal',
  password?: string,
) => {
  const id = randomUUID(),
    draft = defaultDraft()
  draft.art = normalizeArt({ id: template, version: 1 })
  draft.scene = defaultScene(undefined, draft.art)
  draft.card.title = name === 'Star' ? '冬日快乐'.repeat(16) : 'First snow'
  if (name === 'Star') draft.card.subtitle = '平安'.repeat(60)
  draft.card.message = '冬日快乐，愿你平安。\nMay the first snow bring you joy.'
  await send(a, 'gifts', { action: 'create', id, name, draft })
  const row = await (
    await send(a, 'publications', {
      action: 'publish',
      id,
      revision: 1,
      requestId: randomUUID(),
      policy: { opensAt: null, expiresAt: null, password },
    })
  ).json()
  const { credential } = await (
    await send(a, 'publications', { action: 'link', id: row.id })
  ).json()
  return {
    id: row.id as string,
    link: origin + '/?shared#gift=' + credential,
    authorization: 'Bearer ' + credential,
  }
}
const one = await publish('One', 'crystal', 'snow-season'),
  two = await publish('Two')
const { id, authorization } = one
const legacy = await db.connect()
try {
  await legacy.query('BEGIN')
  await legacy.query('CREATE SCHEMA upgrade_test')
  await legacy.query('SET LOCAL search_path=upgrade_test,public')
  for (const file of readdirSync('server/migrations').sort()) {
    if (file.startsWith('005'))
      await legacy.query(
        'INSERT INTO wish_publication SELECT * FROM public.wish_publication',
      )
    await legacy.query(readFileSync('server/migrations/' + file, 'utf8'))
  }
  assert.equal(
    (
      await legacy.query(
        'SELECT 1 FROM wish_share_policy WHERE reply AND bottle AND NOT book',
      )
    ).rowCount,
    2,
  )
} finally {
  await legacy.query('ROLLBACK')
  legacy.release()
}
pass(
  'Populated legacy publications before 005 and 006 retained with private defaults',
)
const read = { action: 'read' }
const note = {
  action: 'send',
  kind: 'reply',
  signature: '',
  body: '❄'.repeat(4000),
  requestId: randomUUID(),
  consent: false,
}
const grant = async (authorization: string, password?: string) => ({
  authorization,
  'x-wishes-grant': (
    await send({ authorization }, 'visit', { password })
  ).headers.get('x-wishes-grant')!,
})
const owner = async (cmd: object = {}, status = 200, headers: Headers = a) =>
  (await send(headers, 'inbox', { id, action: 'inbox', ...cmd }, status)).json()
const guest = async (cmd: object, status = 200, headers: Headers = access) =>
  (await send(headers, 'respond', cmd, status)).json()
await send({ authorization }, 'visit', {}, 401)
await send({ authorization }, 'visit', { password: 'no' }, 401)
const access = await grant(authorization, 'snow-season')
await guest(note, 401, { authorization })
await guest(note, 403)
await send(access, 'openGift', {})
const other = await grant(two.authorization)
await send(other, 'openGift', {})
await guest(note, 401, { ...other, authorization })
await guest(read, 401, { authorization: two.authorization })
await owner({}, 404, b)
await owner({}, 401, {})
await owner({ action: 'toggle', kind: 'book', enabled: true }, 404, b)
await guest({ ...note, kind: 'book', body: 'hi' }, 403)
for (const invalid of [
  { consent: true },
  { body: '   ' },
  { body: note.body + 'a' },
  { signature: 'a'.repeat(41) },
  { kind: 'bottle', body: 'a'.repeat(161) },
  { kind: 'book', body: 'a'.repeat(501) },
  { id },
])
  await guest({ ...note, ...invalid }, 400)
await Promise.all(Array.from({ length: 8 }, () => guest(note)))
assert.equal((await owner()).items.length, 1)
await guest({ ...note, body: 'changed' }, 409)
const seq = (await owner()).items[0].seq
await owner({ action: 'approve', seq }, 404)
await owner({ action: 'delete', seq }, 404, b)
await owner({ action: 'delete', id: two.id, seq }, 404)
assert.deepEqual((await owner({ id: two.id })).items, [])
await owner({ action: 'toggle', kind: 'book', enabled: true })
const book = { ...note, kind: 'book', body: 'private', requestId: randomUUID() }
await guest(book)
await owner({ action: 'approve', seq: (await owner()).items[0].seq }, 404)
assert.deepEqual((await guest(read)).items, [])
await owner({ action: 'delete', seq })
await guest(note, 409)
assert.equal(
  (
    await db.query(
      "SELECT 1 FROM wish_interaction WHERE seq=$1 AND body IS NULL AND signature='' AND NOT consent",
      [seq],
    )
  ).rowCount,
  1,
)
pass(
  'Password, unopened, missing grant, cross-link, second account, length, private consent, 8 concurrent duplicates, deletion and replay',
)
const burst = await Promise.all(
  Array.from({ length: 12 }, () =>
    send(access, 'respond', { ...note, requestId: randomUUID() }, [200, 429]),
  ),
)
assert.equal(burst.filter((r) => r.status === 200).length, 8)
await guest(book)
await db.query(
  "UPDATE wish_interaction SET created_at=now()-interval '2 minutes'",
)
await guest({ ...book, requestId: randomUUID() })
await owner({ action: 'toggle', kind: 'reply', enabled: false })
await guest({ ...note, requestId: randomUUID() }, 403)
await send(a, 'publications', {
  action: 'policy',
  id,
  version: 1,
  policy: { opensAt: null, expiresAt: null, password: 'changed-winter' },
})
await guest(note, 401)
const updated = await grant(authorization, 'changed-winter')
await db.query(
  "UPDATE wish_share_policy SET opens_at=now()+interval '1 minute' WHERE id=$1",
  [id],
)
for (const cmd of [read, book]) await guest(cmd, 425, updated)
await db.query(
  "UPDATE wish_share_policy SET opens_at=null,expires_at=now()-interval '1 minute' WHERE id=$1",
  [id],
)
for (const cmd of [read, book]) await guest(cmd, 410, updated)
await send(a, 'publications', { action: 'revoke', id })
for (const cmd of [read, book]) await guest(cmd, 404, updated)
assert.equal((await owner()).items.length, 10)
await owner({ action: 'delete', seq: (await owner()).items[0].seq })
pass(
  '12 concurrent writes reached 10/min incl. deleted, receipt retry, simulated window aging, disabled reply, rotated password, scheduled/expired fixtures, revoked history and delete',
)

await owner({ id: two.id, action: 'toggle', kind: 'book', enabled: true })
for (let i = 0; i < 21; i++) {
  if (i > 0 && i % 10 === 0)
    await db.query(
      "UPDATE wish_interaction SET created_at=now()-interval '2 minutes' WHERE publication_id=$1",
      [two.id],
    )
  await guest(
    { ...book, body: 'page ' + i, consent: true, requestId: randomUUID() },
    200,
    other,
  )
  const pending = await owner({ id: two.id })
  await owner({ id: two.id, action: 'approve', seq: pending.items[0].seq })
}
const page = await guest(read, 200, other)
assert.equal(page.items.length, 20)
assert.deepEqual(Object.keys(page.items[0]).sort(), [
  'body',
  'createdAt',
  'signature',
])
assert.equal(
  (await guest({ ...read, before: page.before }, 200, other)).items[0].body,
  'page 0',
)
assert.equal((await owner({ id: two.id, before: page.before })).items.length, 1)
await owner({ id: two.id, action: 'toggle', kind: 'book', enabled: false })
assert.deepEqual(
  (await guest({ ...read, before: page.before }, 200, other)).items,
  [],
)
await guest({ ...read, before: 'invalid' }, 400, other)
await owner({ id: two.id, action: 'toggle', kind: 'book', enabled: true })
assert.equal((await guest(read, 200, other)).items.length, 20)
await send(a, 'publications', { action: 'revoke', id: two.id })
await guest(read, 404, other)
await guest({ ...book, requestId: randomUUID() }, 404, other)
pass(
  '21 approved entries through both cursors, restricted guest fields, close blocks even next page, reopen restores, active link revoke blocks read/write',
)
const heart = await publish('Heart', 'heart-of-light'),
  star = await publish('Star', 'stardust'),
  ice = await publish('Ice')
const chrome = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const edge = await chromium.launch({
  executablePath:
    process.env.EDGE_PATH ??
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
})
browsers.push(chrome.version(), edge.version())
const p = await chrome.newPage({
  locale: 'en-US',
  viewport: { width: 1440, height: 900 },
})
const q = await edge.newPage({
  locale: 'en-US',
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
})
for (const page of [p, q]) {
  page.setDefaultTimeout(15000)
  page.on('pageerror', (e) => errors.push(e.name))
  page.on('dialog', (d) => d.accept())
}
const btn = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: join(out, name + '.png') })
  assert.ok(
    await page.evaluate(
      () =>
        Array.from(
          document.querySelectorAll(
            '.library[open],.letter-scroll,.letter-paper',
          ),
        ).every((el) => el.scrollWidth <= el.clientWidth + 1) &&
        document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    name,
  )
}
async function visit(link: string, width: number, height: number) {
  await q.goto('about:blank')
  await q.setViewportSize({ width, height })
  await q.goto(link)
  await q.waitForSelector('#disclosure')
  await q.tap('.gift-envelope')
  await q.waitForSelector('.gift-gate', { state: 'detached' })
  await btn(q, 'Read the letter').first().waitFor()
}
const letter = async () => {
  await btn(q, 'Read the letter').first().click()
  await q.waitForSelector('[data-kind=reply]')
}
const idle = () => p.waitForSelector('.library header button:enabled')
const change = async (name: string) => {
  await btn(p, name).click()
  await idle()
}
const toggle = async () => {
  await p.getByRole('switch', { name: 'Guestbook' }).click()
  await idle()
}
const review = async (body: string, signature = '', consent = false) => {
  await q.fill('.response textarea', body)
  if (signature) await q.fill('.response input:not([type=checkbox])', signature)
  if (consent) await q.check('.response input[type=checkbox]')
  await btn(q, 'Review').click()
  assert.equal(await q.innerText('.response .writing'), body)
}
const confirm = () => btn(q, 'Confirm and send').click()
const back = () => btn(q, 'Back to letter').click()
try {
  await p.context().addCookies([
    {
      url: origin,
      name: a.cookie.split('=')[0],
      value: a.cookie.slice(a.cookie.indexOf('=') + 1),
      httpOnly: true,
    },
  ])
  await p.goto(origin)
  await p.click('.cloud-entry:visible')
  await change('Manage links')
  await p.locator('[data-inbox="' + ice.id + '"]').click()
  await idle()
  await toggle()
  await visit(ice.link, 1440, 900)
  await q.waitForTimeout(1200)
  await shot(q, 'crystal')
  await q.mouse.move(930, 410)
  await q.mouse.down()
  await q.mouse.move(1120, 430, { steps: 12 })
  await q.mouse.up()
  await shot(q, 'crystal-side')
  await letter()
  await shot(q, 'letter')
  await btn(q, 'Write back').focus()
  await q.keyboard.press('Enter')
  await q.waitForSelector('#response-title:focus')
  const body = '新年快乐 ❄️\nHello <img src=x> & "snow"'
  await shot(q, 'reply')
  await review(body, 'Lin 🎄')
  await q.context().setOffline(true)
  await confirm()
  await q.waitForSelector('.response [role=alert]')
  await q.context().setOffline(false)
  let lost = false
  await q.route('**/api/wishes?op=respond', async (r) => {
    if (!lost && r.request().postDataJSON().action === 'send') {
      const result = await r.fetch()
      assert.ok(result.ok())
      lost = true
      await r.abort()
    } else await r.continue()
  })
  await confirm()
  await q.waitForSelector('.response [role=alert]')
  assert.ok(lost)
  await confirm()
  await q.waitForSelector('.sent')
  await back()
  await q.waitForSelector('[data-kind=reply]:focus')
  await btn(q, 'Wish bottle').click()
  await shot(q, 'bottle')
  await review('愿你一路有光 ✨')
  await confirm()
  await q.waitForSelector('.sent')
  await back()
  await btn(q, 'Guestbook').click()
  await review('Welcome <b>冬天</b>', 'Snow', true)
  await confirm()
  await q.waitForSelector('.sent')
  assert.equal(await q.locator('.entries article').count(), 0)
  await change('Refresh')
  assert.equal(await p.locator('.inbox article').count(), 3)
  assert.equal(await p.locator('.inbox article img').count(), 0)
  assert.equal(await p.locator('.inbox article p').last().innerText(), body)
  await p.getByText('Anonymous', { exact: true }).waitFor()
  await shot(p, 'moderate')
  await change('Approve for visitors')
  pass(
    'Production Chrome inbox and touch Edge Crystal: keyboard review, offline, dropped committed response, retry exactly once, private bottle, pending consent and approval',
  )
  await q.emulateMedia({ reducedMotion: 'reduce' })
  await visit(ice.link, 320, 568)
  await letter()
  await btn(q, 'Guestbook').click()
  await q.waitForSelector('.entries article')
  assert.equal(await q.locator('.entries article').count(), 1)
  assert.equal(await q.innerText('.entries article p'), 'Welcome <b>冬天</b>')
  await shot(q, 'book320')
  await q.click('.response .jump')
  await q.waitForSelector('.entries h3:focus')
  await shot(q, 'pages320')
  await change('Hide')
  await back()
  await btn(q, 'Guestbook').click()
  await q.getByText('No shared notes yet.').waitFor()
  await review('visible only to giver')
  await toggle()
  await confirm()
  await q.getByText(/option is closed/).waitFor()
  await back()
  await q.waitForSelector('[data-kind=reply]')
  await q.waitForSelector('[data-kind=book]', { state: 'detached' })
  await toggle()
  await p.locator('.inbox article').first().getByText('Delete').click()
  await idle()
  assert.equal(await p.locator('.inbox article').count(), 2)
  await q.keyboard.press('Escape')
  await q.waitForSelector('.winter-letter', { state: 'detached' })
  pass(
    '320 guestbook plain text, second visit, hidden, stale form refused after close, reopen, delete and Escape',
  )
  for (const [gift, w, h, name] of [
    [heart, 390, 844, 'heart'],
    [star, 320, 568, 'stardust'],
    [ice, 740, 320, 'illustration'],
  ] as const) {
    if (name === 'illustration')
      await q.route('**/assets/winterScene*.js', (r) => r.abort())
    await visit(gift.link, w, h)
    if (name === 'illustration') await q.waitForSelector('.has-fallback')
    await shot(q, name)
    await letter()
    if (name === 'stardust') {
      assert.ok(
        await q
          .locator('.letter-scroll')
          .evaluate((el) => el.clientHeight > 100),
      )
      await q.locator('[data-kind=bottle]').focus()
      await shot(q, 'long-heading')
    }
    await btn(q, 'Wish bottle').click()
    await shot(q, name + '-bottle')
    if (name === 'illustration') {
      const jump = q.locator('.scroll-review')
      await jump.waitFor()
      assert.ok(
        await jump.evaluate(
          (el) => el.getBoundingClientRect().bottom <= innerHeight,
        ),
      )
      await q.fill('.response textarea', 'Snow')
      await jump.focus()
      await q.keyboard.press('Enter')
      await q.waitForSelector('.response form .send:focus')
      await shot(q, 'bottle-review')
      await q.keyboard.press('Enter')
      await q.waitForSelector('.response .buttons')
      pass('Short landscape hint jumps to Review by keyboard without sending')
    } else assert.equal(await q.locator('.scroll-review:visible').count(), 0)
    if (name === 'stardust') {
      await q.click('.winter-letter [lang="zh-CN"]')
      await shot(q, 'bottle-zh')
      await q.click('.winter-letter [lang=en]')
    }
    assert.equal(
      await q
        .locator('.cork')
        .evaluate((el) => getComputedStyle(el).animationName),
      'none',
    )
    await back()
    await btn(q, 'Write back').click()
    await shot(q, name + '-reply')
    await review('冬'.repeat(3998) + '🎄')
    await confirm()
    await q.waitForSelector('.sent')
    pass(name + ' reduced motion, bottle, 4000-unit reply ' + w + 'x' + h)
  }
  await p
    .locator('.inbox article')
    .filter({ hasText: '愿你一路有光' })
    .getByText('Delete')
    .click()
  await idle()
  await p
    .locator('.inbox article')
    .filter({ hasText: 'Lin 🎄' })
    .getByText('Delete')
    .click()
  await idle()
  assert.equal(await p.locator('.inbox article').count(), 1)
  await p.setViewportSize({ width: 320, height: 568 })
  await shot(p, 'inbox320')
  pass('Removed both private kinds, refreshed inbox includes one long reply')
  assert.equal((await q.context().cookies()).length, 0)
  assert.deepEqual(errors, [])
  pass('No visitor cookies or page errors')
} finally {
  await edge.close()
  await chrome.close()
  await db.end()
}
