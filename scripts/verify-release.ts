import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { validateMedia } from '../server/validateMedia'

const origin = 'http://127.0.0.1:4185'
const out = process.env.EVIDENCE!
if (!out || process.env.BETTER_AUTH_URL !== origin || !process.env.WW_AAC)
  throw Error('Use isolated preview and set WW_AAC to ffmpeg')
const fixture = join(out, 'tone.m4a')
execFileSync(
  process.env.WW_AAC,
  [
    '-hide_banner',
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=6',
    '-c:a',
    'aac',
    fixture,
  ],
  { windowsHide: true },
)
const tone = readFileSync(fixture)
const accepted = await validateMedia('audio', tone)
assert.equal(accepted?.mime, 'audio/mp4')
assert.equal(await validateMedia('audio', tone.subarray(0, 90)), undefined)
// PCM mono, 900s at 8 kHz. Legal trailing RIFF padding reaches the file cap.
const wav = Buffer.alloc(20 * 1024 ** 2)
const end = 44 + 900 * 16000
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(8000, 24)
wav.writeUInt32LE(16000, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(end - 44, 40)
wav.write('JUNK', end)
wav.writeUInt32LE(wav.length - end - 8, end + 4)
assert.equal((await validateMedia('audio', wav))?.mime, 'audio/wav')
const assets = readdirSync('dist/assets')
  .filter((n) => /\.(js|css)$/.test(n))
  .map((name) => {
    const data = readFileSync(join('dist/assets', name))
    return {
      name,
      bytes: data.length,
      gzip: gzipSync(data).length,
      review: data
        .toString()
        .match(
          /\(\?<[=!]|\.(?:toSorted|toSpliced|toReversed|findLast|withResolvers|groupBy|fromAsync|isWellFormed)\(|AbortSignal\.(?:any|timeout)|\bstructuredClone\b|:has\(/g,
        ),
    }
  })
const browser = await chromium.launch({
  executablePath:
    process.env.CHROME_PATH ??
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
})
const context = await browser.newContext({
  locale: 'en-US',
  viewport: { width: 1280, height: 800 },
})
const p = await context.newPage()
const cdp = await context.newCDPSession(p)
const results: Record<string, unknown> = { chrome: browser.version(), assets }
const errors: string[] = []
p.on('pageerror', (e) => errors.push(e.name))
p.on('console', (m) => {
  if (
    m.type() === 'error' &&
    /content security policy|shader error/i.test(m.text())
  )
    errors.push('CSP or shader')
})
function record(key: string, val: unknown = true) {
  results[key] = val
  writeFileSync(
    join(out, 'release.json'),
    JSON.stringify({ ...results, time: new Date(), errors }, null, 2),
  )
  console.log(key)
}
const btn = (name: string) =>
  p.getByRole('button', { name, exact: true }).first()
const ready = '.scene-surface[tabindex="0"] canvas'
const playing = async () => {
  const toggle = p.locator('.music-audition button').first()
  await toggle.click()
  await p
    .getByText('Music is playing.', { exact: true })
    .first()
    .waitFor({ state: 'attached' })
  await toggle.click()
}
try {
  p.setDefaultTimeout(18000)
  await p.addInitScript(() => {
    for (const key of [
      'toSorted',
      'toReversed',
      'toSpliced',
      'with',
      'findLast',
      'findLastIndex',
    ])
      Reflect.deleteProperty(Array.prototype, key)
    Reflect.deleteProperty(window, 'createImageBitmap')
    document.addEventListener(
      'visibilitychange',
      () =>
        (document.documentElement.dataset.visibility =
          (document.documentElement.dataset.visibility ?? '') +
          document.visibilityState +
          ' '),
    )
  })
  const page = await p.goto(origin + '/?template=crystal')
  assert.match(page!.headers()['content-security-policy'], /script-src 'self';/)
  await p.waitForSelector(ready)
  record(
    'firstScene',
    await p.evaluate(() => ({
      elapsedMs: performance.now(),
      paint: performance
        .getEntriesByType('paint')
        .map((e) => [e.name, e.startTime]),
      resources: (
        performance.getEntriesByType('resource') as PerformanceResourceTiming[]
      ).map((e) => [new URL(e.name).pathname, e.transferSize]),
    })),
  )
  await p.click('[aria-controls=draft-editor]')
  await p.click('#editor-tab-music')
  await p.check('[name=music-enabled]')
  const audio = '#editor-panel-music input[type=file]'
  await p.setInputFiles(audio, fixture)
  await p.waitForSelector('.music-filename')
  await playing()
  await p.setInputFiles(audio, {
    name: 'cut.m4a',
    mimeType: 'audio/mp4',
    buffer: tone.subarray(0, 90),
  })
  await p.getByText('This audio file could not be read.').waitFor()
  assert.match(await p.innerText('.music-filename'), /tone.m4a/)
  await p.screenshot({ path: join(out, 'decode.png') })
  record('aacPlayedAndBadImportKeptTrack', tone.length)
  await p.setInputFiles(audio, {
    name: 'limit.wav',
    mimeType: 'audio/wav',
    buffer: wav,
  })
  await p
    .getByText('limit.wav', { exact: true })
    .filter({ visible: true })
    .first()
    .waitFor()
  await playing()
  record('maxWavPlayed', wav.length)
  await p.click('#editor-tab-memories')
  await btn('Clear').click()
  const photo = await sharp('public/memories/berries.webp')
    .resize(1600, 1600)
    .webp()
    .toBuffer()
  await p.setInputFiles(
    '#editor-panel-memories input[type=file]',
    Array.from({ length: 20 }, (_, i) => ({
      name: i + '.webp',
      mimeType: 'image/webp',
      buffer: photo,
    })),
  )
  await p.waitForSelector('.editor-thumbs li:nth-child(20)', {
    state: 'attached',
    timeout: 60000,
  })
  record('photos20', { edge: 1600, each: photo.length })
  await btn('Scene preview').click()
  const sample = async () => {
    await cdp.send('HeapProfiler.collectGarbage')
    return {
      ...(await cdp.send('Runtime.getHeapUsage')),
      ...(await cdp.send('Memory.getDOMCounters')),
    }
  }
  record('loaded', await sample())
  for (let i = 0; i < 20; i++) {
    if (i === 10) record('tenCycles', await sample())
    await btn('Photo album').click()
    await p.locator('.photo-viewer').waitFor()
    await p.keyboard.press('Escape')
    await p.waitForSelector('.photo-viewer', { state: 'detached' })
    await p.click('[aria-controls=draft-editor]')
    await btn('Scene preview').click()
  }
  record('twentyCycles', await sample())
  const tab = await p.context().newPage()
  await tab.bringToFront()
  await cdp.send('Page.setWebLifecycleState', { state: 'frozen' })
  await new Promise((resolve) => setTimeout(resolve, 2000))
  await cdp.send('Page.setWebLifecycleState', { state: 'active' })
  await tab.close()
  await p.bringToFront()
  await p.waitForSelector(ready)
  record(
    'lifecycle',
    await p.evaluate(() => ({
      events: document.documentElement.dataset.visibility,
      hidden: document.hidden,
    })),
  )
  await p
    .locator(ready)
    .first()
    .evaluate((el) => {
      const ext = (el as HTMLCanvasElement)
        .getContext('webgl2')!
        .getExtension('WEBGL_lose_context')!
      ext.loseContext()
      setTimeout(() => ext.restoreContext(), 1500)
    })
  await p.waitForSelector('.is-recovering')
  await p.waitForSelector(ready)
  record('contextRestored', await sample())
  await p.screenshot({ path: join(out, 'restored.png') })
  for (let i = 1; i <= 4; i++) {
    const callbacks = await p.evaluate<number>(`new Promise(resolve=>{
 const start=performance.now()
 let count=0
 const frame=()=>{count++;if(performance.now()-start>=30000)resolve(count);else requestAnimationFrame(frame)}
 requestAnimationFrame(frame)
 })`)
    record('seconds' + i * 30, { callbacks, ...(await sample()) })
  }
  await p
    .locator(ready)
    .first()
    .evaluate((el) =>
      (el as HTMLCanvasElement)
        .getContext('webgl2')!
        .getExtension('WEBGL_lose_context')!
        .loseContext(),
    )
  await p.waitForSelector('.has-fallback')
  await btn('Photo album').click()
  await p.locator('.photo-viewer-list').waitFor({ state: 'attached' })
  await p.keyboard.press('Escape')
  await btn('Read the letter').click()
  await p.waitForSelector('.winter-letter')
  await p.keyboard.press('Escape')
  assert.deepEqual(errors, [])
  record('timeoutIllustratedAlbumAndLetter', await sample())
} finally {
  await browser.close()
}
