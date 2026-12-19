import { spawnSync, spawn, execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { join, resolve } from 'node:path'
import { mkdirSync, mkdtempSync, writeFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:net'
import { once } from 'node:events'

const suite = process.argv[2]
if (
  ![
    'api',
    'browser',
    'session',
    'media',
    'files',
    'publish',
    'share',
    'interactions',
  ].includes(suite)
)
  throw Error(
    'Choose api, browser, media, files, publish, share, interactions or session',
  )
const executable = (name: string) =>
  join(
    process.env.PG_BIN ?? '',
    name + (process.platform === 'win32' ? '.exe' : ''),
  )
const origin = 'http://127.0.0.1:4185'
const probe = createServer()
probe.listen(4185, '127.0.0.1')
await once(probe, 'listening')
probe.close()
await once(probe, 'close')

const root = resolve('artifacts/phase-05-2')
mkdirSync(root, { recursive: true })
const out = join(root, new Date().toISOString().replaceAll(':', '-'))
mkdirSync(out)
console.log(out)
const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8' }).trim()
writeFileSync(
  join(out, 'source.json'),
  JSON.stringify(
    {
      suite,
      start: new Date(),
      sha: git('rev-parse', 'HEAD'),
      changes: git('status', '--short'),
      node: process.version,
    },
    null,
    2,
  ),
)
const data = mkdtempSync(join(tmpdir(), 'ww052-'))
const pw = randomBytes(24).toString('hex')
const url = new URL('postgresql://127.0.0.1:56494/postgres')
url.username = 'tester'
url.password = pw
const env = {
  ...process.env,
  WISH_MEDIA_DIR: data + '-files',
  DATABASE_URL: url.href,
  DATABASE_URL_DIRECT: url.href,
  BETTER_AUTH_SECRET: randomBytes(40).toString('hex'),
  BETTER_AUTH_URL: origin,
}
function run(exe: string, args: string[]) {
  const r = spawnSync(exe, args, {
    env,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 90000,
  })
  if (r.status !== 0)
    throw Error(
      'Failed ' + exe + ' ' + (r.stderr ?? '').replaceAll(pw, '[redacted]'),
    )
  return r.stdout
}
const version = run(executable('postgres'), ['--version'])
writeFileSync(data + '.pw', pw + '\n', { mode: 0o600, flag: 'wx' })
try {
  run(executable('initdb'), [
    '-D',
    data,
    '-U',
    'tester',
    '--pwfile=' + data + '.pw',
    '--auth=scram-sha-256',
    '--locale=C',
    '--encoding=UTF8',
  ])
} finally {
  unlinkSync(data + '.pw')
}
const ctl = executable('pg_ctl')
const started = spawnSync(
  ctl,
  [
    '-D',
    data,
    '-o',
    '-h 127.0.0.1 -p 56494',
    '-l',
    join(data, 'server.log'),
    '-w',
    'start',
  ],
  { stdio: 'ignore', windowsHide: true },
)
if (started.status !== 0) throw Error('pg_ctl start failed')
let server
try {
  const migrate = () =>
    run(process.execPath, ['--import', 'tsx', 'server/migrate.ts'])
  writeFileSync(join(out, 'migration.txt'), version + migrate() + migrate())
  server = spawn(process.execPath, ['--import', 'tsx', 'server/preview.ts'], {
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
  for (let n = 0; ; n++) {
    if (server.exitCode !== null || n >= 80) throw Error('Preview unavailable')
    if (await fetch(origin).catch(() => false)) break
    await new Promise((r) => setTimeout(r, 300))
  }
  process.env.EVIDENCE = out
  process.env.BETTER_AUTH_URL = origin
  if (suite === 'interactions') {
    process.env.WW_TEST_DATABASE = url.href
    await import('./verify-interactions')
  } else if (suite === 'publish') {
    process.env.WW_TEST_DATABASE = url.href
    process.env.WISH_MEDIA_DIR = env.WISH_MEDIA_DIR
    await import('./verify-publish')
  } else if (suite === 'share') {
    process.env.WW_TEST_DATABASE = url.href
    await import('./verify-share')
  } else if (suite === 'files') await import('./verify-files')
  else if (suite === 'media') {
    process.env.WW_TEST_DATABASE = url.href
    process.env.WISH_MEDIA_DIR = env.WISH_MEDIA_DIR
    await import('./verify-media')
  } else if (suite === 'api') {
    process.env.WW_TEST_DATABASE = url.href
    await import('./verify-cloud')
  } else if (suite === 'session') await import('./verify-session')
  else await import('./verify-browser')
} finally {
  server?.kill()
  run(ctl, ['-D', data, '-w', 'stop'])
  console.log('Stopped isolated cluster', data)
}
