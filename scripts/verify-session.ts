import { chromium, request } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defaultDraft } from '../src/draft/model'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
if (!out || process.env.BETTER_AUTH_URL !== origin)
  throw Error('Use isolated local preview')
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
})
const context = await browser.newContext({ locale: 'en-US' })
const page = await context.newPage()
page.on('dialog', (d) => d.accept())
page.setDefaultTimeout(10000)
const transport = await request.newContext()
const api = origin + '/api/wishes?op='
const session = async () => {
  const r = await context.request.get(api + 'session')
  return r.json()
}
const show = async () => {
  await page.locator('.cloud-entry:visible').click()
  await page.locator('.library header button:enabled').waitFor()
}
const click = (name: string) =>
  page.locator('.library').getByRole('button', { name, exact: true }).click()
const title = page.locator('input[name=title]')
const openGift = async () => {
  await page.locator('.open').first().click()
  await page.locator('[aria-controls=draft-editor]').click()
  await page.click('#editor-tab-card')
}
async function notify(value: string) {
  await page.evaluate(
    (newValue) =>
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'winter-wishes.account', newValue }),
      ),
    value,
  )
}
const account = () => ({
  email: randomUUID() + '@example.invalid',
  password: randomUUID(),
})
const a = account(),
  b = account()
async function enter(body: ReturnType<typeof account>, op = 'login') {
  const response = await context.request.post(api + op, {
    headers: { origin },
    data: body,
  })
  assert.equal(response.status(), 200)
  return session()
}
const observations: Record<string, unknown> = { chrome: browser.version() }
function record(label: string, value: unknown) {
  observations[label] = value
  console.log(label, value)
  writeFileSync(
    join(out, 'session.json'),
    JSON.stringify({ ...observations, time: new Date() }, null, 2),
  )
}
try {
  const A = await enter(a, 'register')
  const firstCookies = await context.cookies()
  const data = {
    action: 'create',
    name: 'A private gift',
    id: randomUUID(),
    draft: defaultDraft(),
  }
  data.draft.card.title = 'A private title'
  const first = await context.request.post(api + 'gifts', {
    headers: { origin, 'x-wishes-user': A.id, 'x-wishes-session': A.sessionId },
    data,
  })
  assert.equal(first.status(), 200)
  await page.goto(origin)
  await page.locator('.cloud-entry:visible').click()
  const exit = page.getByRole('button', { name: 'Sign out', exact: true })
  await exit.waitFor()
  await page.locator('.library header button:enabled').waitFor()
  const B = await enter(b, 'register')
  assert.notEqual(A.id, B.id)
  const staleResponse = page.waitForResponse(api + 'logout')
  await exit.click()
  const stale = await staleResponse
  await stale.finished()
  const survived = (await session()).id === B.id
  record('stale A sends logout with B cookie', {
    status: stale.status(),
    survived,
  })
  await enter(a)
  await page.reload()
  await page.locator('.cloud-entry:visible').click()
  await exit.waitFor()
  await page.locator('.library header button:enabled').waitFor()
  // Forward the server response through a separate cookie jar, releasing it only after B signs in.
  let release!: () => void
  const delayed = new Promise<void>((resolve) => {
    release = resolve
  })
  let arrived!: (count: number) => void
  const processed = new Promise<number>((resolve) => {
    arrived = resolve
  })
  await page.route(
    api + 'logout',
    async (route) => {
      const req = route.request()
      const response = await transport.fetch(req.url(), {
        method: 'POST',
        headers: await req.allHeaders(),
        data: req.postData()!,
      })
      assert.equal(response.status(), 200)
      arrived(
        response
          .headersArray()
          .filter((h) => h.name.toLowerCase() === 'set-cookie').length,
      )
      await delayed
      await route.fulfill({ response })
    },
    { times: 1 },
  )
  const response = page.waitForResponse(api + 'logout')
  await exit.click()
  const cookies = await processed
  assert.ok(!(await session()).id)
  await enter(b)
  assert.equal((await session()).id, B.id)
  release()
  await (await response).finished()
  const after = (await session()).id === B.id
  record('A logout response delivered after B login', { cookies, after })
  assert.equal(stale.status(), 403)
  assert.ok(survived && after && cookies === 0)
  const secondCookies = await context.cookies()
  await page.reload()
  await show()
  const hint = page.waitForResponse(api + 'session')
  await notify('logout-delayed')
  await (await hint).finished()
  await exit.waitFor()
  record('old logout notification keeps B', true)

  // Two independently valid browser sessions. Switch the jar without any notification.
  for (const action of ['list', 'open', 'save']) {
    await context.addCookies(firstCookies)
    await page.reload()
    if (action !== 'list') await show()
    if (action === 'save') {
      await openGift()
      await title.fill('A saved during switch')
      await show()
    }
    let switched = false
    await page.route(
      api + 'gifts',
      async (route) => {
        assert.equal(route.request().postDataJSON().action, action)
        const held = await route.fetch()
        assert.equal(held.status(), 200)
        await context.addCookies(secondCookies)
        switched = true
        await route.fulfill({ response: held })
      },
      { times: 1 },
    )
    if (action === 'list') await show()
    if (action === 'open') await page.locator('.open').first().click()
    if (action === 'save') await click('Save changes')
    await page.waitForSelector('.library input[type=email]')
    assert.ok(switched)
    assert.equal(await page.locator('.library article').count(), 0)
    assert.equal(await title.inputValue(), '')
    assert.equal((await session()).id, B.id)
    record('delayed ' + action + ' discarded without storage signal', true)
  }
  await context.addCookies(firstCookies)
  await page.reload()
  await show()
  await openGift()
  assert.equal(await title.inputValue(), 'A saved during switch')
  await title.fill('Local edit after network error')
  await page.route(api + 'session', (route) => route.abort(), { times: 1 })
  const failure = page.waitForEvent(
    'requestfailed',
    (r) => r.url() === api + 'session',
  )
  await notify('login-delayed')
  await failure
  await page.waitForTimeout(100)
  assert.equal(await title.inputValue(), 'Local edit after network error')
  await show()
  let committed = 0
  await page.route(
    api + 'gifts',
    async (route) => {
      const result = await route.fetch()
      committed = result.status()
      await route.abort()
    },
    { times: 1 },
  )
  await click('Save changes')
  await page.locator('.library section').getByText('Save failed').waitFor()
  assert.equal(committed, 200)
  await click('Save changes')
  await page
    .locator('.library section')
    .getByText('Conflict', { exact: true })
    .waitFor()
  assert.equal(await title.inputValue(), 'Local edit after network error')
  await page.screenshot({ path: join(out, 'lost-receipt.png') })
  await openGift()
  assert.equal(await title.inputValue(), 'Local edit after network error')
  record('network failure keeps edits; committed save with dropped response', {
    committed,
    retry: 'conflict',
    reopened: true,
  })
  await title.fill('Private unsaved A')
  await context.clearCookies()
  await show()
  await page.fill('.library input[type=email]', b.email)
  await page.fill('.library input[type=password]', b.password)
  await click('Sign in')
  await exit.waitFor()
  assert.equal(await title.inputValue(), '')
  assert.equal(await page.locator('.library article').count(), 0)
  await click('Sign out')
  await page.locator('.library input[type=email]').waitFor()
  await page.fill('.library input[type=email]', a.email)
  await page.fill('.library input[type=password]', a.password)
  await click('Sign in')
  await exit.waitFor()
  assert.equal(await title.inputValue(), '')
  record('signing into B after A lost its cookie discards A recovery', true)
  await openGift()
  await title.fill('Do not restore after explicit sign out')
  const current = await session()
  const loggedOut = await context.request.post(api + 'logout', {
    headers: {
      origin,
      'x-wishes-user': current.id,
      'x-wishes-session': current.sessionId,
    },
    data: {},
  })
  assert.equal(loggedOut.status(), 200)
  await page.locator('[aria-controls=draft-editor]').waitFor({ timeout: 22000 })
  assert.equal(await title.inputValue(), '')
  await show()
  await page.fill('.library input[type=email]', a.email)
  await page.fill('.library input[type=password]', a.password)
  await click('Sign in')
  await exit.waitFor()
  assert.equal(await title.inputValue(), '')
  record(
    'explicit logout without storage notification: visible tab fallback cleared; same user cannot recover',
    true,
  )
} finally {
  await transport.dispose()
  await browser.close()
}
