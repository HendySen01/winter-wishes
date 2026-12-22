import { chromium, type Page } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import jsQR from 'jsqr'
import sharp from 'sharp'
import { Pool } from 'pg'
import { localTime } from '../src/draft/share'
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
if (!out || process.env.BETTER_AUTH_URL !== origin)
  throw Error('Isolated preview only')
const dbUrl = new URL(process.env.WW_TEST_DATABASE!)
if (dbUrl.host !== '127.0.0.1:56494') throw Error('Isolated cluster only')
const db = new Pool({ connectionString: dbUrl.href })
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
const checks: string[] = [],
  errors: string[] = []
function pass(message: string) {
  console.log(message)
  checks.push(message)
  writeFileSync(
    join(out, 'share.json'),
    JSON.stringify(
      {
        time: new Date(),
        chrome: chrome.version(),
        edge: edge.version(),
        checks,
        errors,
        assets: readdirSync('dist/assets').filter((x) => x.endsWith('.js')),
      },
      null,
      2,
    ),
  )
}
const email = randomUUID() + '@example.invalid',
  password = randomUUID()
const btn = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true })
const library = async (page: Page) => {
  await page.click('.cloud-entry:visible')
  await idle(page)
}
const idle = (page: Page) =>
  page.waitForSelector('.library header button:enabled')
const edit = async (page: Page) => {
  await page.click('[aria-controls=draft-editor]')
  await page.click('#editor-tab-memories')
}
const auth = async (page: Page, register = false) => {
  if (register) await btn(page, 'Create account').click()
  await page.fill('.library input[type=email]', email)
  await page.fill('.library input[type=password]', password)
  await page.click('.library form .primary')
  await page.waitForSelector('.account')
  await idle(page)
}
const shot = async (page: Page, name: string) => {
  await page.screenshot({ path: join(out, name + '.png') })
  assert.ok(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        Array.from(
          document.querySelectorAll('.library[open],.editor-photo-actions'),
        ).every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
    name,
  )
}
const upload = async (page: Page) => {
  await btn(page, 'Upload private files').click()
  await idle(page)
}
const photo = 'public/memories/berries.webp'
const picker = '#editor-panel-memories input[type=file]'
const saved = async (page: Page) => {
  await btn(page, 'Save changes').click()
  await page
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
}
let writes = 0
for (const page of [p, q]) {
  page.setDefaultTimeout(40000)
  page.on('dialog', (d) => d.accept())
  page.on('response', (r) => {
    if (r.status() === 429)
      console.log('429', new URL(r.url()).searchParams.get('op'))
  })
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 90)))
  page.on('request', (r) => {
    if (r.url().endsWith('op=part')) writes++
  })
}
try {
  await p.goto(origin + '/?template=crystal&magic=demo')
  await edit(p)
  assert.equal(await p.locator('.editor-thumbs li').count(), 6)
  await btn(p, 'Clear').click()
  assert.equal(await p.locator('.editor-thumbs li').count(), 0)
  await p.setInputFiles(picker, Array(20).fill(photo))
  await p.waitForSelector('.editor-thumbs li:nth-child(20)')
  await p.fill('[name=photo-caption]', 'Private snow')
  await btn(p, 'Move photo later').click()
  await p.click('#editor-tab-scene')
  await p.check('[name=director]')
  await p.click('#editor-tab-card')
  await p.fill('[name=title]', 'Snowlight')
  await p.fill('[name=message]', 'A quiet December')
  await p.click('#editor-tab-music')
  await p.check('[name=music-rhythm]')
  const wav = readFileSync('public/music/candle-piano.wav')
  const large = Buffer.concat([wav, ...Array(5).fill(wav.subarray(44))])
  large.writeUInt32LE(large.length - 8, 4)
  large.writeUInt32LE(large.length - 44, 40)
  await p.setInputFiles('#editor-panel-music input[type=file]', {
    name: 'fixture.wav',
    mimeType: 'audio/wav',
    buffer: large,
  })
  await p.waitForSelector('.music-filename')
  await library(p)
  await auth(p, true)
  await btn(p, 'Import local gift').click()
  await p.fill('.library form input', 'Snow')
  await btn(p, 'Confirm').click()
  await p.waitForSelector('.library .open')
  assert.equal(writes, 0)
  await shot(p, 'explicit')
  pass(
    '6 samples, zero, 20 imported, reorder, caption, WAV. No file transfer on registration or import.',
  )

  assert.ok(await btn(p, 'Publish gift').isDisabled())
  await upload(p)
  await p.getByText('Uploaded. Save changes', { exact: false }).waitFor()
  await shot(p, 'save-hint')
  await saved(p)
  let link = ''
  await p.exposeFunction('receiveLink', (value: string) => {
    link = value
  })
  await p.evaluate(
    () =>
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: Reflect.get(window, 'receiveLink'),
        },
      }).clipboard !== undefined,
  )
  let lost = false
  await p.route('**/api/wishes?op=publications', async (r) => {
    if (!lost && r.request().postDataJSON().action === 'publish') {
      await r.fetch()
      lost = true
      await r.abort()
    } else await r.continue()
  })
  await btn(p, 'Publish gift').click()
  await p.waitForSelector('.library [role=alert]')
  await idle(p)
  const leaks: string[] = []
  q.on('request', (r) => {
    if (
      (!r.url().startsWith(origin) && /^https?:/.test(r.url())) ||
      r.url().includes('#gift=') ||
      r.headers().cookie
    )
      leaks.push('unexpected request')
  })
  const publish = async (count: number) => {
    link = ''
    await btn(p, 'Publish gift').click()
    await p.waitForSelector('.shares article')
    await idle(p)
    assert.equal(await p.locator('.shares article').count(), count)
    await btn(p, 'Copy link').first().click()
    await idle(p)
    assert.ok(
      link.startsWith(origin + '/?shared#gift=') &&
        link.split('=')[1].length === 43,
    )
    return link
  }
  const visit = async (url: string) => {
    await q.goto('about:blank')
    await q.goto(url)
    await q.waitForSelector('.shared-status', { state: 'hidden' })
    assert.ok(q.url() === origin + '/?shared')
    assert.equal(await q.locator('.cloud-entry').count(), 0)
    assert.ok(
      await q.evaluate(
        (secret) =>
          ![localStorage, sessionStorage].some((s) =>
            JSON.stringify(s).includes(secret),
          ),
        url.split('=')[1],
      ),
    )
    await q.waitForSelector('#disclosure')
    await q.click('.gift-envelope')
    await q.waitForSelector('.gift-gate', { state: 'detached' })
    await btn(q, 'Photo album').waitFor()
  }
  const first = await publish(1)
  // Simulate the protected Preview response without any real platform credentials.
  for (const locale of ['en-US', 'zh-CN']) {
    const page = await edge.newPage({
      locale,
      viewport: { width: 320, height: 568 },
    })
    const zh = locale === 'zh-CN'
    const retry = btn(page, zh ? '重试' : 'Try again')
    let attempts = 0
    await page.route('**/api/wishes?op=visit', async (route) => {
      switch (++attempts) {
        case 1:
          return route.fulfill({
            status: 401,
            json: {
              error: { message: 'Protected deployment' },
              message: 'Protected by Vercel Authentication',
              vercel_auth_enabled: true,
            },
          })
        case 2:
          return route.fulfill({
            status: 401,
            contentType: 'text/html',
            body: '<html>Login - Vercel</html>',
          })
        case 3:
          return route.fulfill({
            status: 403,
            headers: { 'x-vercel-mitigated': 'deny' },
            contentType: 'text/html',
            body: '<html>Blocked</html>',
          })
        case 4:
          return route.fulfill({
            contentType: 'text/html',
            body: '<html>internal</html>',
          })
        case 5:
          return route.abort()
        default:
          return route.continue()
      }
    })
    await page.goto(first + '&from=singlemessage')
    await page.getByText(/Vercel/).waitFor()
    const login = page.locator('.shared-status a:not(.privacy-link)')
    assert.equal(await login.getAttribute('href'), '/')
    assert.equal(await login.getAttribute('target'), '_blank')
    await shot(page, 'platform-' + locale)
    await retry.click()
    await page.getByText(/Vercel/).waitFor()
    await retry.click()
    await page.getByText(/Vercel/).waitFor()
    await retry.click()
    await page.getByText(zh ? /无法读取/ : /could not read/).waitFor()
    await retry.click()
    await page.getByText(zh ? /连接中断/ : /Connection interrupted/).waitFor()
    await retry.click()
    await page.waitForSelector('#disclosure')
    assert.equal(attempts, 6)
    assert.equal(page.url(), origin + '/?shared')
    await page.unroute('**/api/wishes?op=visit')
    await page.route('**/api/wishes?op=visit', (route) =>
      route.fulfill({ status: 403, json: { error: 'forbidden' } }),
    )
    await page.goto('about:blank')
    await page.goto(first)
    await page.getByText(zh ? /来源不一致/ : /allowed gift origin/).waitFor()
    assert.equal(await retry.count(), 0)
    await page.close()
    pass(
      locale +
        ' platform, WAF, origin-mismatch, HTML and network failures handled cleanly on mobile viewport',
    )
  }
  await shot(p, 'published')
  pass(
    'Upload guidance, lost committed receipt, retry returned one publication. Clipboard sink simulated.',
  )
  await q.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        'playing',
        () => {
          if (this.src.startsWith('blob:'))
            document.body.dataset.playing = 'yes'
        },
        { once: true },
      )
      return play.call(this)
    }
    const decode = OfflineAudioContext.prototype.decodeAudioData
    OfflineAudioContext.prototype.decodeAudioData = async function (data) {
      const buffer = await decode.call(this, data)
      document.body.dataset.rms = String(buffer.sampleRate)
      return buffer
    }
  })
  await q.setViewportSize({ width: 1440, height: 900 })
  await visit(first)
  await btn(q, 'Pause music').waitFor()
  await q.waitForSelector('body[data-playing=yes][data-rms="12000"]')
  await btn(q, 'Photo album').click({ trial: true })
  await shot(q, 'crystal')
  await btn(q, 'Photo album').click()
  await q.waitForSelector('.photo-viewer')
  assert.match(await q.innerText('.photo-viewer-count'), /20/)
  await shot(q, 'album')
  await q.click('.photo-viewer-header > button:last-child')
  await q.waitForSelector('.photo-viewer', { state: 'hidden' })
  await btn(q, 'Read the letter').first().click()
  await q.waitForSelector('.winter-letter')
  assert.ok((await q.innerText('.winter-letter')).includes('A quiet December'))
  await q.click('.letter-actions > button')
  await q.waitForSelector('.winter-letter', { state: 'hidden' })
  await q.click('.scene-settings summary')
  await q.click('.magic-open')
  await q.click('.surprise button')
  if (!(await q.locator('.scene-settings[open]').count()))
    await q.click('.scene-settings summary')
  await q.click('.scatter')
  await q.waitForTimeout(2400)
  await shot(q, 'scatter')
  await q.click('.scene-settings summary')
  await q.click('.gather')
  await q.waitForSelector('[data-structure=whole]')
  await q.waitForTimeout(800)
  await q.click('.scene-settings summary')
  await q.click('.capture')
  await q.waitForSelector('.scene-export[open] img')
  const download = q.waitForEvent('download')
  await q.click('.scene-export a')
  const capture = join(out, 'private-test.png')
  await (await download).saveAs(capture)
  assert.equal(readFileSync(capture).toString('ascii', 1, 4), 'PNG')

  pass(
    'Anonymous Crystal, WAV playing event, 12kHz decode, 20-photo album, letter, magic, scatter, gather and PNG',
  )
  await btn(p, 'Close').click()
  await btn(p, 'Unlink private audio').click()
  assert.equal(await p.inputValue('[name=music-track]'), 'candle-piano')
  await p.click('#editor-tab-scene')
  let count = 1
  for (const [name, width, height] of [
    ['heart-of-light', 390, 844],
    ['stardust', 320, 568],
  ] as const) {
    await p
      .locator('label.template-choice')
      .filter({ has: p.locator('input[value="' + name + '"]') })
      .click()
    await library(p)
    await saved(p)
    const url = await publish(++count)
    await q.setViewportSize({ width, height })
    await q.emulateMedia({ reducedMotion: 'reduce' })
    await visit(url)
    await q.waitForSelector('.scene-surface canvas')
    await shot(q, name)
    await btn(p, 'Close').click()
    pass(name + ' anonymous reduced motion ' + width + ' and unlink')
  }
  await p.setViewportSize({ width: 320, height: 568 })
  await library(p)
  await btn(p, 'Manage links').click()
  await idle(p)
  await shot(p, 'links-320')
  await p.evaluate(() =>
    Reflect.deleteProperty(navigator.clipboard, 'writeText'),
  )
  await btn(p, 'Copy link').last().click()
  await idle(p)
  assert.ok((await p.inputValue('.shares input')) === first)
  await p.locator('.shares .actions button').nth(1).click()
  await idle(p)
  assert.equal(await p.locator('.shares input').count(), 0)
  pass(
    'Clipboard unavailable: selected first publication from three, manual link matched, refresh cleared it',
  )
  await btn(p, 'Close').click()
  await p.setViewportSize({ width: 1440, height: 900 })
  await library(p)
  await db.query('UPDATE wish_gift SET revision=revision+1')
  await btn(p, 'Publish gift').click()
  await p.getByText(/The draft changed/).waitFor()
  await shot(p, 'conflict')
  assert.equal((await db.query('SELECT * FROM wish_publication')).rowCount, 3)
  await btn(p, 'Reopen latest version').click()
  await p.waitForSelector('.library', { state: 'hidden' })
  await library(p)
  await p.click('.share-options summary')
  const secret = randomUUID()
  await p.fill('[name=share-password]', secret)
  await p.fill(
    '[name=opensAt]',
    localTime(new Date(Date.now() + 120000).toISOString()),
  )
  await p.fill(
    '[name=expiresAt]',
    localTime(new Date(Date.now() + 300000).toISOString()),
  )
  await shot(p, 'settings')
  await btn(p, 'Publish gift').click()
  await p.waitForSelector('.shares article')
  await idle(p)
  const latest = p.locator('.shares article').first()
  await latest.getByText(/Password protected/).waitFor()
  await latest.getByText(/No opens recorded/).waitFor()
  await btn(p, 'Copy link').first().click()
  await idle(p)
  const original = await p.inputValue('.shares input')
  await btn(p, 'QR code').first().click()
  await p.waitForSelector('figure img')
  const qrDownload = p.waitForEvent('download')
  await p.click('figure a')
  const png = await (await qrDownload).path()
  const pixels = await sharp(png)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  const decoded = jsQR(
    new Uint8ClampedArray(pixels.data),
    pixels.info.width,
    pixels.info.height,
  )
  assert.ok(decoded && decoded.data === original)
  const scanned = decoded.data
  const browserPreview = await p.locator('figure img').screenshot()
  const preview = await sharp(browserPreview)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  assert.ok(
    jsQR(
      new Uint8ClampedArray(preview.data),
      preview.info.width,
      preview.info.height,
    )?.data === original,
  )
  pass(
    'Stale publish blocked with reopen action, combined policy published. Local QR preview and PNG download decoded to exact private link (no QR retained).',
  )
  const target = (
    await db.query(
      'SELECT id FROM wish_publication ORDER BY published_at DESC LIMIT 1',
    )
  ).rows[0].id
  const opened = async () =>
    (
      await db.query('SELECT opened_at FROM wish_share_policy WHERE id=$1', [
        target,
      ])
    ).rows[0].opened_at
  await db.query(
    "UPDATE wish_share_policy SET opens_at=clock_timestamp()+interval '6 seconds' WHERE id=$1",
    [target],
  )
  await q.clock.setFixedTime(new Date(Date.now() + 86400000 * 365))
  await q.goto('about:blank')
  await q.goto(scanned)
  await q.waitForSelector('.countdown')
  await shot(q, 'waiting-320')
  assert.equal(await q.locator('.gift-gate').count(), 0)
  const enter = async (s: string) => {
    await q.fill('.shared-status input', s)
    await btn(q, 'Unlock').click()
  }
  await enter(randomUUID())
  await q.getByText(/Incorrect password/).waitFor()
  await shot(q, 'locked-320')
  await enter(secret)
  await q.waitForSelector('.shared-status', { state: 'hidden' })
  await q.waitForSelector('#disclosure')
  await shot(q, 'disclosure-320')
  await q.setViewportSize({ width: 740, height: 320 })
  await shot(q, 'disclosure-landscape')
  await q.setViewportSize({ width: 320, height: 568 })
  assert.equal(await opened(), null)
  await q.reload()
  await q.getByText(/reopen the original link/).waitFor()
  await shot(q, 'reload')
  await q.goto(scanned)
  await enter(secret)
  await q.waitForSelector('.shared-status', { state: 'hidden' })
  await q.click('.gift-envelope')
  await btn(q, 'Photo album').waitFor()
  const stamp = await opened()
  assert.ok(stamp)
  await btn(p, 'Refresh').click()
  await latest.getByText(/First opened/).waitFor()
  await shot(p, 'opened')
  pass(
    'Edge opened decoded QR at 320px with device clock one year ahead. Countdown, password retry, no open on visit, clean reload hint, acknowledged open and creator status passed.',
  )
  await q.goto('about:blank')
  await q.goto(scanned)
  await enter(secret)
  await q.waitForSelector('.shared-status', { state: 'hidden' })
  await btn(p, 'Share settings').first().click()
  const next = randomUUID()
  await p.setViewportSize({ width: 320, height: 568 })
  await shot(p, 'edit-320')
  await p.fill('[name=share-password]', next)
  await btn(p, 'Save changes').click()
  await p.getByText(/Share settings updated/).waitFor()
  await q.click('.gift-envelope')
  await q.getByText(/Access changed/).waitFor()
  await btn(q, 'Try again').click()
  await enter(next)
  await q.waitForSelector('.shared-status', { state: 'hidden' })
  await q.click('.gift-envelope')
  await btn(q, 'Photo album').waitFor()
  assert.deepEqual(await opened(), stamp)
  await db.query(
    'UPDATE wish_share_policy SET expires_at=clock_timestamp() WHERE id=$1',
    [target],
  )
  await q.goto('about:blank')
  await q.goto(scanned)
  await q.getByText(/link has expired/).waitFor()
  await shot(q, 'expired')
  pass(
    'Password rotation while sealed rejected previous grant. New password worked, repeat kept first time, server expiry blocked reentry.',
  )
  await p.setViewportSize({ width: 1440, height: 900 })
  await q.setViewportSize({ width: 740, height: 320 })
  await q.route('**/assets/winterScene*.js', (r) => r.abort())
  await visit(first)
  await q.waitForSelector('.has-fallback')
  await shot(q, 'fallback')
  await btn(q, 'Photo album').click()
  await q.waitForSelector('.photo-viewer')
  await shot(q, 'fallback-album')
  await btn(p, 'Revoke link').last().click()
  await idle(p)
  await q.goto('about:blank')
  await q.goto(first)
  await q.getByText(/no longer active/).waitFor()
  await shot(q, 'revoked')
  assert.deepEqual(leaks, [])
  assert.deepEqual(errors, [])
  pass(
    '320 management, short landscape illustration and album, revoked link blocked, no guest cookies, external requests or page errors',
  )
} finally {
  await db.end()
  await chrome.close()
  await edge.close()
}
