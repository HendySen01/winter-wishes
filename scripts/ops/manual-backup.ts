import assert from 'node:assert/strict'
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, sep } from 'node:path'
import type { PoolClient } from 'pg'
import { capture, digest, encrypt, type Archive } from './archive'
import { exclusive } from './maintenance'

// Called on an operator's machine with a verified direct session and read-only
// object access. Keep the returned receipt independently of the encrypted file.
export async function manualBackup(
  db: PoolClient,
  source: Archive['source'],
  read: (key: string) => Promise<Buffer>,
  inventory: () => Promise<{
    hasMore: boolean
    files: { key: string; size: number }[]
  }>,
  publicPem: string,
  file: string,
) {
  assert(!process.env.GITHUB_ACTIONS && !process.env.VERCEL)
  assert(isAbsolute(file) && file.endsWith('.jwe'))
  const offset = relative(
    await realpath(new URL('../../', import.meta.url)),
    await realpath(dirname(file)),
  )
  assert(offset === '..' || offset.startsWith('..' + sep) || isAbsolute(offset))
  return exclusive(db, async () => {
    const sizes = new Map<string, number>()
    const archive = await capture(
      db,
      source,
      async (key) => {
        const bytes = await read(key)
        assert(bytes.length === sizes.get(key))
        return bytes
      },
      async () => {
        const { hasMore, files } = await inventory()
        assert(hasMore === false && files.length <= 80)
        let total = 0
        for (const { key, size } of files) {
          assert(!sizes.has(key) && Number.isSafeInteger(size) && size > 0)
          sizes.set(key, size)
          total += size
        }
        assert(total <= 24 * 1024 ** 2)
        return [...sizes.keys()]
      },
    )
    const sealed = await encrypt(archive, publicPem)
    const sha256 = digest(sealed)
    await writeFile(file, sealed, { flag: 'wx', mode: 0o600 })
    assert(digest(await readFile(file)) === sha256)
    return { at: archive.at, source, objects: archive.objects.length, sha256 }
  })
}
