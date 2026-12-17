import { chromium, type Page } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { writeFileSync, readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
if (!out || process.env.BETTER_AUTH_URL !== origin)
  throw Error('Use isolated local preview')
const chrome =
  process.env.CHROME_PATH ??
  'C:/Program Files/Google/Chrome/Application/chrome.exe'
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
})
const edge = await chromium.launch({
  executablePath:
    process.env.EDGE_PATH ??
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  headless: true,
})
const errors: string[] = []
const checks: string[] = []
function pass(item: string) {
  checks.push(item)
  console.log(item)
  writeFileSync(
    join(out, 'browser.json'),
    JSON.stringify(
      {
        checks,
        errors,
        chrome: browser.version(),
        node: process.version,
        time: new Date(),
        assets: readdirSync('dist/assets').filter((s) => /\.(js|css)$/.test(s)),
      },
      null,
      2,
    ),
  )
}
const email = randomUUID().slice(0, 8) + '@example.invalid',
  password = randomUUID()
const button = (p: Page, name: string) =>
  p.locator('.library').getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => button(p, name).click()
const library = async (p: Page) => {
  await p.locator('.cloud-entry:visible').click()
  await p.locator('.library header button:enabled').waitFor()
}
const close = (p: Page) => p.locator('.library header button').click()
const edit = (p: Page) => p.locator('[aria-controls=draft-editor]').click()
const title = (p: Page) => p.locator('input[name=title]')
const card = (p: Page) => p.click('#editor-tab-card')
const shot = async (p: Page, name: string) => {
  await p.screenshot({ path: join(out, name + '.png') })
  const fits = await p.evaluate(() =>
    Array.from(
      document.querySelectorAll('.library[open],.masthead,.editor-heading'),
    ).every((el) => el.scrollWidth <= el.clientWidth + 1),
  )
  assert.ok(fits, 'overflow ' + name)
}
async function auth(p: Page, create = false) {
  if (create) await click(p, 'Create account')
  await p.fill('.library input[type=email]', email)
  await p.fill('.library input[type=password]', password)
  await p.click('.library form .primary')
  await p.waitForSelector('.account')
  await p.waitForSelector('.library header button:enabled')
}
async function named(p: Page, action: string, name: string) {
  await click(p, action)
  const input = p.locator('.library form input')
  const samples: Record<string, string> = {
    'Import local gift': '🎄'.repeat(80),
    'New gift': 'a'.repeat(80),
    'Rename Cloud B': '雪'.repeat(80),
    'Copy saved version Cloud A': 'A冬🎄!'.repeat(20),
    'Save as a new gift': '👩‍💻❄️'.repeat(16),
  }
  const expected = samples[action]
  assert.equal(Array.from(expected).length, 80)
  await input.fill('')
  assert.ok(await button(p, 'Confirm').isDisabled())
  if (action === 'Import local gift') {
    await p
      .context()
      .grantPermissions(['clipboard-write', 'clipboard-read'], { origin })
    await p.evaluate(
      (text) => navigator.clipboard.writeText(text),
      expected + '🎄',
    )
    await input.press('Control+v')
    assert.equal(await input.inputValue(), expected)
    await input.press('Backspace')
    assert.equal(Array.from(await input.inputValue()).length, 79)
    await p.keyboard.insertText('🎄')
    await p.keyboard.insertText('🎄')
    await shot(p, 'desktop-80')
  } else if (action === 'Rename Cloud B') {
    await input.fill('雪'.repeat(79))
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('Input.imeSetComposition', {
      text: 'xue',
      selectionStart: 3,
      selectionEnd: 3,
    })
    assert.ok((await input.inputValue()).endsWith('xue'))
    assert.ok(await button(p, 'Confirm').isDisabled())
    await cdp.send('Input.insertText', { text: '雪雪' })
    await cdp.detach()
  } else if (action === 'New gift')
    await input.pressSequentially(expected + 'z')
  else await input.fill(expected + '🎄')
  assert.equal(await input.inputValue(), expected)
  const response = p.waitForResponse(
    (r) =>
      r.url().endsWith('op=gifts') &&
      r.request().postDataJSON().name === expected,
  )
  await click(p, 'Confirm')
  assert.equal((await (await response).json()).name, expected)
  await click(p, 'Rename ' + expected)
  assert.equal(await input.inputValue(), expected)
  pass(action + ' submits and reloads 80 Unicode code points')
  await p.fill('.library form input', name)
  await click(p, 'Confirm')
  await p.locator('.open').filter({ hasText: name }).waitFor()
}
async function open(p: Page, name: string) {
  await p.locator('.open').filter({ hasText: name }).click()
  await p.locator('.library').waitFor({ state: 'hidden' })
}
const context = await browser.newContext({
  locale: 'en-US',
  viewport: { width: 1440, height: 900 },
})
function observe(p: Page) {
  p.setDefaultTimeout(16000)
  p.on('pageerror', (e) => {
    errors.push(e.message.slice(0, 120))
    console.log('page error', e.message.slice(0, 120))
  })
  p.on('dialog', (d) => d.accept())
}
const p = await context.newPage()
observe(p)
try {
  await p.goto(origin + '/?template=crystal&magic=demo')
  await edit(p)
  await card(p)
  await title(p).fill('First snow')
  await p.click('#editor-tab-music')
  await p.check('[name=music-rhythm]')
  await p.selectOption('[name=music-track]', 'snow-box')
  await p.click('.music-audition .audio-controls button:first-child')
  await p
    .getByText('Music is playing.', { exact: true })
    .first()
    .waitFor({ state: 'attached' })
  await p.click('.music-audition .audio-controls button:first-child')
  await library(p)
  await shot(p, 'signin')
  await auth(p, true)
  assert.equal(await p.locator('.open').count(), 0)
  await named(p, 'Import local gift', 'Cloud A')
  await named(p, 'Copy saved version Cloud A', 'Cloud B')
  await named(p, 'Rename Cloud B', 'Winter B')
  await shot(p, 'gifts')
  await click(p, 'Delete Winter B')
  await click(p, 'Cancel')
  await named(p, 'New gift', 'Blank')
  await open(p, 'Winter B')
  await edit(p)
  await card(p)
  assert.equal(await title(p).inputValue(), 'First snow')
  await title(p).fill('Second')
  await title(p).pressSequentially(' snow')
  await library(p)
  await click(p, 'Save changes')
  await p
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
  await click(p, 'Delete Blank')
  await click(p, 'Delete')
  await p
    .locator('article')
    .filter({ hasText: 'Blank' })
    .waitFor({ state: 'detached' })
  await close(p)
  pass(
    'local creation, decoded music, sign-up without upload, import, copy, rename, new, open, edit, save, cancel and confirm deletion',
  )
  await p.reload()
  await library(p)
  await open(p, 'Cloud A')
  await edit(p)
  await card(p)
  assert.equal(await title(p).inputValue(), 'First snow')
  pass('refresh restores session, distinct gifts')
  const other = await edge.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const q = await other.newPage()
  observe(q)
  await q.goto(origin)
  await library(q)
  await auth(q)
  await open(q, 'Cloud A')
  await edit(q)
  assert.ok(await q.isChecked('input[value=crystal]'))
  assert.ok(await q.isChecked('[name=magic-gift]'))
  await q.click('#editor-tab-music')
  assert.ok(await q.isChecked('[name=music-rhythm]'))
  assert.equal(await q.inputValue('[name=music-track]'), 'snow-box')
  await card(q)
  assert.equal(await title(q).inputValue(), 'First snow')
  await title(q).fill('Mobile version')
  await shot(q, 'mobile-editor')
  await library(q)
  await click(q, 'Save changes')
  await q
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
  await shot(q, 'mobile')
  await click(q, 'New gift')
  await q.fill('.library form input', '🎄'.repeat(81))
  assert.equal(await q.inputValue('.library form input'), '🎄'.repeat(80))
  await shot(q, 'mobile-80')
  await click(q, 'Cancel')
  pass(
    'Edge ' +
      edge.version() +
      ' login restores Crystal, music, magic and card, touch 390',
  )
  await title(p).fill('Desktop version')
  await library(p)
  await click(p, 'Save changes')
  await p
    .locator('.library section')
    .getByText('Conflict', { exact: true })
    .waitFor()
  await shot(p, 'conflict')
  await named(p, 'Save as a new gift', 'Recovered')
  await close(p)
  await title(p).fill('Offline')
  await library(p)
  await context.setOffline(true)
  await click(p, 'Save changes')
  await p
    .locator('.library section')
    .getByText('Save failed', { exact: true })
    .waitFor()
  await shot(p, 'offline')
  await context.setOffline(false)
  await click(p, 'Save changes')
  await p
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
  await close(p)
  pass(
    'stale writer conflict, rescue as new, simulated offline failure and retry',
  )
  await title(p).fill('Unsaved before expiry')
  await context.clearCookies()
  await library(p)
  await p.locator('.library [role=alert]').waitFor()
  await auth(p)
  await click(p, 'Save changes')
  await p
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
  await open(p, 'Recovered')
  await edit(p)
  await card(p)
  assert.equal(await title(p).inputValue(), 'Unsaved before expiry')
  await p.click('#editor-tab-memories')
  await p.setInputFiles(
    '#editor-panel-memories input[type=file]',
    'public/memories/berries.webp',
  )
  await p.waitForSelector('.editor-thumbs li:nth-child(7)')
  await p.locator('.editor-thumbs li:last-child button').click()
  await p.fill('[name=photo-caption]', 'Local keepsake')
  await p.click('#editor-tab-music')
  await p.setInputFiles(
    '#editor-panel-music input[type=file]',
    'public/music/candle-piano.wav',
  )
  await p.waitForSelector('.music-filename')
  await library(p)
  const pending = p.waitForRequest(
    (r) => r.url().endsWith('op=gifts') && r.postDataJSON().action === 'save',
  )
  await click(p, 'Save changes')
  const payload = (await pending).postData()!
  assert.ok(!/blob:|\.wav|\.webp|data:image|data:audio/.test(payload))
  await p
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
  await close(p)
  const second = await context.newPage()
  observe(second)
  await second.route('**/assets/winterScene*.js', (r) => r.abort())
  await second.goto(origin)
  await library(second)
  await open(second, 'Recovered')
  await second.waitForSelector('.has-fallback')
  await second.waitForTimeout(1700)
  await shot(second, 'illustrated')
  await edit(second)
  await second.click('#editor-tab-memories')
  await second.getByText(/Local keepsake/).waitFor()
  await shot(second, 'missing')
  await second.getByRole('button', { name: 'Remove placeholder' }).click()
  assert.equal(await second.getByText(/Local keepsake/).count(), 0)
  await second.click('#editor-tab-music')
  assert.match(
    await second.locator('[name=music-track] option:checked').innerText(),
    /unavailable/,
  )
  await library(second)
  const removed = second.waitForRequest(
    (r) => r.url().endsWith('op=gifts') && r.postDataJSON().action === 'save',
  )
  await click(second, 'Save changes')
  const cleaned = (await removed).postDataJSON().draft
  assert.equal(cleaned.memories.items.length, 6)
  assert.ok(
    cleaned.memories.items.every(
      (m: { asset: { kind: string } }) => m.asset.kind === 'sample',
    ),
  )
  await second
    .locator('.library section')
    .getByText('Saved', { exact: true })
    .waitFor()
  pass(
    'local WebP + WAV only placeholders, captions restored in illustrated fallback, photo placeholder removed and saved',
  )
  await library(p)
  await click(p, 'Sign out')
  await second.waitForSelector('.library input[type=email]')
  assert.equal(await title(second).inputValue(), '')
  await second.close()
  await p.waitForSelector('.library input[type=email]')
  assert.equal(await p.locator('.library article').count(), 0)
  assert.equal(await title(p).inputValue(), '')
  assert.equal(await p.locator('.music-filename').count(), 0)
  pass(
    'simulated cookie loss, same-account recovery, cross-tab logout clears UI and media',
  )
  await click(p, 'Create account')
  await p.fill('.library input[type=email]', randomUUID() + '@example.invalid')
  await p.fill('.library input[type=password]', randomUUID())
  await p.click('.library form .primary')
  await p.locator('.library').getByText('No cloud gifts yet.').waitFor()
  assert.equal(await title(p).inputValue(), '')
  await click(p, 'Sign out')
  await p.waitForSelector('.library input[type=email]')
  await close(p)
  await p.route(
    '**/api/wishes?op=session',
    (r) => r.fulfill({ status: 503, json: { error: 'unavailable' } }),
    { times: 1 },
  )
  await library(p)
  await p
    .locator('.library [role=alert]')
    .filter({ hasText: 'Service unavailable' })
    .waitFor()
  await close(p)
  await edit(p)
  pass(
    'new account sees empty list, simulated 503 keeps local editor available',
  )
  await q.click('.library header button')
  await q.keyboard.press('Escape')
  await q.locator('.masthead button[lang=zh-CN]').click()
  await q.setViewportSize({ width: 320, height: 568 })
  await shot(q, 'zh-scene')
  await library(q)
  await shot(q, 'zh-gifts')
  await click(q, '新建礼物')
  await q.fill('.library form input', '🎄'.repeat(80))
  assert.equal(await q.inputValue('.library form input'), '🎄'.repeat(80))
  await shot(q, 'zh-80')
  await click(q, '取消')
  await click(q, '退出登录')
  await q.waitForSelector('.library input[type=email]')
  await other.close()
  pass('Chinese 320, sign out independent session')
  for (const template of ['stardust', 'heart-of-light', 'crystal']) {
    await p.goto(origin + '/?template=' + template + '&magic=demo&view=gift')
    assert.equal(await p.locator('.cloud-entry').count(), 0)
    await p.click('.gift-envelope')
    await p.waitForSelector('.gift-gate', { state: 'detached' })
    await p.locator('.scene-settings summary').click()
    await p.locator('.magic-open').click({ timeout: 35000 })
    await p.locator('.surprise button').click()
    if (!(await p.locator('.scene-settings[open]').count()))
      await p.click('.scene-settings summary')
    await p.click('.scatter')
    await p.waitForTimeout(2200)
    await shot(p, template)
    await p.click('.scene-settings summary')
    await p.click('.capture')
    await p.waitForSelector('.scene-export[open] img')
    const received = p.waitForEvent('download')
    await p.click('.scene-export a')
    const target = join(out, template + '-export.png')
    await (await received).saveAs(target)
    const bytes = readFileSync(target)
    assert.equal(bytes.toString('ascii', 1, 4), 'PNG')
    assert.equal(bytes.readUInt32BE(16), 1920)
    await p.click('.scene-export button')
    await p.click('.gather')
    pass(
      template +
        ' visitor gift, surprise, scatter, PNG ' +
        bytes.readUInt32BE(16) +
        'x' +
        bytes.readUInt32BE(20) +
        ', gather',
    )
  }
  assert.deepEqual(errors, [])
} catch (e) {
  for (const [i, pg] of [...browser.contexts(), ...edge.contexts()]
    .flatMap((c) => c.pages())
    .entries())
    await pg
      .screenshot({ path: join(out, 'failed-' + i + '.png') })
      .catch(() => {})
  throw e
} finally {
  await browser.close()
  await edge.close()
}
