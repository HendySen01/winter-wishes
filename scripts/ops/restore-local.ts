import { Pool } from 'pg'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { isAbsolute, relative, sep } from 'node:path'
import { decrypt } from './archive'
import { restore } from './restore'
import { readFiles } from './manual-files'

async function run() {
  const env = process.env
  const uri = new URL(env.WW_RESTORE_DIRECT ?? '')
  const files = process.argv[2] === '--isolated-files'
  assert(
    (files || process.argv[2] === '--isolated') &&
      !env.VERCEL &&
      !env.GITHUB_ACTIONS,
  )
  assert(
    uri.protocol === 'postgresql:' &&
      uri.hostname === '127.0.0.1' &&
      /^\/ww_restore_[a-z0-9_]+$/.test(uri.pathname) &&
      !uri.search,
  )
  const directory = env.WW_RESTORE_MEDIA ?? ''
  const offset = relative(process.cwd(), directory)
  assert(
    isAbsolute(directory) &&
      (offset.startsWith('..' + sep) || isAbsolute(offset)),
  )
  const archive = await (files ? readFiles : decrypt)(
    files ? env.WW_ARCHIVE! : await readFile(env.WW_ARCHIVE!, 'utf8'),
    env.WW_TRUSTED_SHA256!,
    await readFile(env.WW_PRIVATE_KEY_FILE!, 'utf8'),
  )
  const pool = new Pool({
    connectionString: uri.href,
    connectionTimeoutMillis: 8000,
  })
  const client = await pool.connect()
  try {
    const result = await restore(client, archive, directory)
    console.log(
      JSON.stringify({ at: archive.at, source: archive.source, ...result }),
    )
  } finally {
    client.release(true)
    await pool.end()
  }
}
run().catch(() => {
  console.error(
    'Restore stopped. Keep the target isolated and use a new empty target on retry.',
  )
  process.exitCode = 1
})
