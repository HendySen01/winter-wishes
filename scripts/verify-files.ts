import { chromium, type Page } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
if (!out || process.env.BETTER_AUTH_URL !== origin)
  throw Error('Isolated preview only')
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
    join(out, 'files.json'),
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
const open = async (page: Page) => {
  await page.click('.library .open')
  await page.waitForSelector('.library', { state: 'hidden' })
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
  await p.setInputFiles(picker, Array(6).fill(photo))
  await p.waitForSelector('.editor-thumbs li:nth-child(6)')
  await p.fill('[name=photo-caption]', 'Private snow')
  await btn(p, 'Move photo later').click()
  await p.click('#editor-tab-scene')
  await p.check('[name=director]')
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
    '6 samples, zero, six imported, reorder, caption, WAV. No file transfer on registration or import.',
  )
  let count = 0
  await p.route('**/api/wishes?op=part', (r) =>
    ++count === 3 ? r.abort() : r.continue(),
  )
  await upload(p)
  await p.waitForSelector('.library [role=alert]')
  await p.unroute('**/api/wishes?op=part')
  await upload(p)
  assert.equal(writes, 9)
  await saved(p)
  pass(
    'Injected failure on third file, retry skipped first two, revision saved',
  )
  await q.goto(origin)
  await library(q)
  await auth(q)
  await open(q)
  await edit(q)
  await q.waitForSelector('.editor-thumbs li:nth-child(6)')
  await q.click('.editor-thumbs li:nth-child(2) button')
  assert.equal(await q.inputValue('[name=photo-caption]'), 'Private snow')
  await shot(q, 'mobile')
  await q.setViewportSize({ width: 320, height: 568 })
  await btn(q, 'Replace file').scrollIntoViewIfNeeded()
  await shot(q, 'small')
  await q.setViewportSize({ width: 740, height: 320 })
  await btn(q, 'Replace file').scrollIntoViewIfNeeded()
  await shot(q, 'short')
  await q.setViewportSize({ width: 390, height: 844 })
  await q.click('#editor-tab-music')
  assert.equal(
    await q.locator('[name=music-track] option:checked').innerText(),
    'Private audio',
  )
  await q.click('.music-audition .audio-controls button:first-child')
  await q
    .getByText('Music is playing.', { exact: true })
    .first()
    .waitFor({ state: 'attached' })
  await q.click('.music-audition .audio-controls button:first-child')
  await q.click('#editor-tab-scene')
  assert.ok(await q.isChecked('[name=director]'))
  pass(
    'Edge touch 390, 320, short 740x320, restored six thumbnails, order, caption, director and playback',
  )
  await q.click('#editor-tab-memories')
  const chooser = q.waitForEvent('filechooser')
  await btn(q, 'Replace file').click()
  await (await chooser).setFiles('public/memories/chalet.webp')
  await q.waitForSelector('.cloud-entry:enabled')
  await library(q)
  await upload(q)
  await saved(q)
  await btn(p, 'Close').click()
  await p.click('#editor-tab-memories')
  await p.setInputFiles(picker, Array(14).fill(photo))
  await p.waitForSelector('.editor-thumbs li:nth-child(20)')
  await library(p)
  await upload(p)
  await btn(p, 'Save changes').click()
  await p
    .locator('.library section')
    .getByText('Conflict', { exact: true })
    .waitFor()
  await btn(p, 'Save as a new gift').click()
  await p.fill('.library form input', 'Rescue')
  await btn(p, 'Confirm').click()
  await p.locator('.open').filter({ hasText: 'Rescue' }).waitFor()
  pass(
    'Edge replaced file, stale Chrome saved 20 as independent gift after revision conflict',
  )
  await p.reload()
  await library(p)
  await p.locator('.open').filter({ hasText: 'Rescue' }).click()
  await p.waitForSelector('.library', { state: 'hidden' })
  await edit(p)
  await p.waitForSelector('.editor-thumbs li:nth-child(20)')
  await shot(p, 'twenty')
  await p.click('#editor-tab-scene')
  for (const name of ['heart-of-light', 'stardust', 'crystal']) {
    await p
      .locator('label.template-choice')
      .filter({ has: p.locator('input[value="' + name + '"]') })
      .click()
    await p.waitForSelector('.scene-surface canvas')
    await p.waitForTimeout(1000)
    await shot(p, 'private-' + name)
  }
  await p.check('[name=director]')
  await p.check('[name=magic-gift]')
  await p.click('#editor-tab-memories')
  assert.equal(await p.locator('.editor-thumbs li').count(), 20)
  pass('Changed all three templates with 20 restored private photos')
  await p.evaluate(() => {
    const decode = OfflineAudioContext.prototype.decodeAudioData
    OfflineAudioContext.prototype.decodeAudioData = async function (data) {
      const buffer = await decode.call(this, data)
      document.body.dataset.rms = String(buffer.sampleRate)
      return buffer
    }
  })
  await btn(p, 'Full gift').click()
  await p.click('.gift-envelope')
  await p.waitForSelector('.gift-gate', { state: 'detached' })
  await p.waitForSelector('body[data-rms="12000"]')
  await p.click('.scene-settings summary')
  await p.click('.magic-open')
  await p.click('.surprise button')
  if (!(await p.locator('.scene-settings[open]').count()))
    await p.click('.scene-settings summary')
  await p.click('.scatter')
  await p.waitForTimeout(2400)
  await shot(p, 'scatter')
  await p.click('.scene-settings summary')
  await p.click('.gather')
  await p.waitForSelector('[data-structure=whole]')
  await p.waitForTimeout(800)
  await p.click('.scene-settings summary')
  await p.click('.capture')
  await p.waitForSelector('.scene-export[open] img')
  const download = p.waitForEvent('download')
  await p.click('.scene-export a')
  const target = join(out, 'private-test.png')
  await (await download).saveAs(target)
  assert.equal(readFileSync(target).toString('ascii', 1, 4), 'PNG')
  pass(
    'Refresh 20, crystal full gift, OfflineAudioContext 12kHz decode, magic, scatter, gather, PNG download',
  )
  await p.route('**/assets/winterScene*.js', (r) => r.abort())
  await p.reload()
  await library(p)
  await open(p)
  await p.waitForSelector('.has-fallback')
  await shot(p, 'illustration')
  await edit(p)
  await p.waitForSelector('.editor-thumbs li:nth-child(20)')
  await p.click('#editor-tab-music')
  await p.setInputFiles(
    '#editor-panel-music input[type=file]',
    'public/music/snow-box.wav',
  )
  await p.waitForSelector('.music-filename')
  await library(p)
  let release!: () => void
  const wait = new Promise<void>((resolve) => (release = resolve))
  let ready!: () => void
  const received = new Promise<void>((resolve) => (ready = resolve))
  await p.route('**/api/wishes?op=part', async (r) => {
    const response = await r.fetch()
    ready()
    await wait
    await r.fulfill({ response }).catch(() => {})
  })
  await btn(p, 'Upload private files').click()
  await received
  await btn(p, 'Cancel').click()
  release()
  await idle(p)
  assert.ok(await btn(p, 'Upload private files').isVisible())
  await p.unroute('**/api/wishes?op=part')
  await upload(p)
  await saved(p)
  pass(
    'Illustration restores 20, abort after server wrote audio, retry and save',
  )
  await btn(p, 'Close').click()
  await p.setInputFiles(
    '#editor-panel-music input[type=file]',
    'public/music/candle-piano.wav',
  )
  await p.waitForSelector('.music-filename')
  await library(p)
  const other = await chrome.newContext()
  const registration = await other.request.post(
    origin + '/api/wishes?op=register',
    {
      headers: { origin },
      data: {
        email: randomUUID() + '@example.invalid',
        password: randomUUID(),
      },
    },
  )
  assert.ok(registration.ok())
  let delayed = false
  await p.route('**/api/wishes?op=part', async (route) => {
    const response = await route.fetch()
    assert.equal(response.status(), 200)
    await p.context().addCookies(await other.cookies())
    delayed = true
    await route.fulfill({ response })
  })
  await btn(p, 'Upload private files').click()
  await p.waitForSelector('.library input[type=email]')
  assert.ok(delayed)
  assert.equal(
    await p
      .locator(
        '.library .open,.music-filename,.editor-thumbs img[src^="blob:"]',
      )
      .count(),
    0,
  )
  await other.close()
  pass(
    'Held real final part response until B cookie replaced A, no notification, A account and media discarded',
  )
  await q.route('**/api/wishes?op=media', (route) =>
    route.fulfill({ status: 503, json: { error: 'unavailable' } }),
  )
  await q.click('.library .open')
  await q.waitForSelector('.library [role=alert]')
  await btn(q, 'Close').click()
  await edit(q)
  await q
    .getByText(/Private snow/)
    .first()
    .waitFor()
  pass('Simulated storage outage preserves caption and editable gift')
  assert.deepEqual(errors, [])
} catch (e) {
  for (const [index, page] of [p, q].entries()) {
    console.log(
      index,
      await page.locator('.library [role=alert]').allTextContents(),
    )
    await page
      .screenshot({ path: join(out, 'failed-' + index + '.png') })
      .catch(() => {})
  }
  throw e
} finally {
  await chrome.close()
  await edge.close()
}
