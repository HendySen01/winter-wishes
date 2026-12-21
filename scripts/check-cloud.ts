import assert from 'node:assert/strict'
import { Pool } from 'pg'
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
    'keepalive',
    'files',
    'publish',
    'share',
    'interactions',
    'release',
    'capacity',
    'ops',
  ].includes(suite)
)
  throw Error(
    'Choose api, browser, media, keepalive, files, publish, share, interactions, release, capacity, ops or session',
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

const root = resolve('artifacts/phase-06a')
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
const data = mkdtempSync(join(tmpdir(), 'ww06a-'))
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
  if (suite === 'capacity') {
    const pool = new Pool({ connectionString: url.href })
    try {
      // Force the final migration to fail in this newly initialized cluster.
      await pool.query('CREATE TABLE wish_budget(dummy integer)')
      assert.throws(migrate, /Migration failed during 007_budget.sql/)
      const {
        rows: [state],
      } = await pool.query(
        "SELECT to_regclass('wish_gift') IS NULL AS rolled_back, to_regclass('wish_migrations') IS NULL AS ledger_absent, to_regclass('session') IS NOT NULL AS auth_retained",
      )
      assert.deepEqual(state, {
        rolled_back: true,
        ledger_absent: true,
        auth_retained: true,
      })
      await pool.query('ALTER TABLE wish_budget RENAME TO injected_conflict')
      writeFileSync(join(out, 'rollback.json'), JSON.stringify(state))
    } finally {
      await pool.end()
    }
  }
  writeFileSync(join(out, 'migration.txt'), version + migrate() + migrate())
  server = spawn(process.execPath, ['--import', 'tsx', 'server/preview.ts'], {
    env,
    stdio: suite === 'ops' ? 'pipe' : 'inherit',
    windowsHide: true,
  })
  let logged = 0
  if (suite === 'ops') {
    for (const pipe of [server.stdout, server.stderr])
      pipe!.on('data', (chunk) => {
        logged += chunk.length
      })
  }
  for (let n = 0; ; n++) {
    if (server.exitCode !== null || n >= 80) throw Error('Preview unavailable')
    if (await fetch(origin).catch(() => false)) break
    await new Promise((r) => setTimeout(r, 300))
  }
  // Exclude the preview server's startup banner.
  logged = 0
  process.env.EVIDENCE = out
  process.env.BETTER_AUTH_URL = origin
  if (suite === 'ops') {
    process.env.WW_TEST_DATABASE = url.href
    process.env.WISH_MEDIA_DIR = env.WISH_MEDIA_DIR
    await import('./verify-ops')
    writeFileSync(join(out, 'app-log.json'), JSON.stringify({ logged }))
    assert.equal(logged, 0)
  } else if (suite === 'release') await import('./verify-release')
  else if (suite === 'capacity') {
    process.env.WW_TEST_DATABASE = url.href
    await import('./verify-capacity')
  } else if (suite === 'interactions') {
    process.env.WW_TEST_DATABASE = url.href
    await import('./verify-interactions')
  } else if (suite === 'publish') {
    process.env.WW_TEST_DATABASE = url.href
    process.env.WISH_MEDIA_DIR = env.WISH_MEDIA_DIR
    await import('./verify-publish')
  } else if (suite === 'share') {
    process.env.WW_TEST_DATABASE = url.href
    await import('./verify-share')
  } else if (suite === 'keepalive') await import('./verify-keepalive')
  else if (suite === 'files') await import('./verify-files')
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
