import assert from 'node:assert/strict'
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  realpath,
  writeFile,
} from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { CompactEncrypt, compactDecrypt, importPKCS8, importSPKI } from 'jose'
import { z } from 'zod'
import { partSize } from '../../src/draft/media'
import { digest, required, schema, tables, verify } from './archive'

// An offline alternative to the small single-file backup. Stop writes and GC
// before BOTH exports. The independent receipt authenticates the manifest.
const header = { alg: 'RSA-OAEP-256', enc: 'A256GCM' }
const limit = 28 * 1024 ** 2
const summary = z.strictObject({
  version: z.literal('manual-files/1'),
  db: schema,
  hashes: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
})
const manifest = 'manifest.jwe'

async function outside(path: string) {
  assert(isAbsolute(path))
  const offset = relative(
    await realpath(new URL('../../', import.meta.url)),
    await realpath(path),
  )
  assert(offset === '..' || offset.startsWith('..' + sep) || isAbsolute(offset))
}

async function bounded(file: string, max: number) {
  const info = await lstat(file)
  assert(info.isFile() && info.size > 0 && info.size <= max)
  const data = await readFile(file)
  assert(data.length === info.size)
  return data
}

export async function exportFiles(
  input: unknown,
  media: string,
  destination: string,
  publicPem: string,
) {
  assert(!process.env.GITHUB_ACTIONS && !process.env.VERCEL)
  await outside(media)
  await outside(dirname(destination))
  const db = schema.parse(input)
  assert(
    !db.objects.length &&
      db.rows.session === '[]' &&
      db.rows.verification === '[]',
  )
  const expected = required(db.rows)
  const keys = await readdir(media)
  // Withdrawn data must not be copied. Permit only known failed remnants.
  const ignored = new Set<string>()
  for (const m of JSON.parse(db.rows.wish_media)) {
    if (m.state !== 'failed') continue
    assert(
      Number.isSafeInteger(m.bytes) && m.bytes > 0 && m.bytes <= 20 * 1024 ** 2,
    )
    ignored.add(m.id)
    for (let i = 0; i + partSize < m.bytes; i += partSize)
      ignored.add(m.id + '-' + i)
  }
  const included = keys.filter((k) => !ignored.has(k))
  assert(
    included.length === expected.size && included.every((k) => expected.has(k)),
  )
  const key = await importSPKI(publicPem, header.alg)
  assert((key.algorithm as RsaKeyAlgorithm).modulusLength >= 3072)
  const hashes: Record<string, string> = {}
  await mkdir(destination, { mode: 0o700 })
  async function save(name: string, data: Buffer) {
    const sealed = await new CompactEncrypt(data)
      .setProtectedHeader(header)
      .encrypt(key)
    const file = join(destination, name)
    await writeFile(file, sealed, { flag: 'wx', mode: 0o600 })
    const sha = digest(sealed)
    assert(digest(await readFile(file)) === sha)
    return sha
  }
  let bytes = 0
  for (const [name, length] of expected) {
    const file = await bounded(join(media, name), 20 * 1024 ** 2)
    assert(!length || file.length === length)
    bytes += file.length
    hashes[name] = await save(name + '.jwe', file)
  }
  const meta = Buffer.from(
    JSON.stringify(summary.parse({ version: 'manual-files/1', db, hashes })),
  )
  assert(meta.length <= limit)
  const sha256 = await save(manifest, meta)
  return { at: db.at, source: db.source, objects: expected.size, bytes, sha256 }
}

export async function readFiles(
  directory: string,
  trusted: string,
  privatePem: string,
) {
  await outside(directory)
  const key = await importPKCS8(privatePem, header.alg)
  async function open(name: string, hash: string) {
    const sealed = await bounded(join(directory, name), 2 * limit)
    assert(digest(sealed) === hash)
    const { plaintext } = await compactDecrypt(sealed.toString(), key, {
      keyManagementAlgorithms: [header.alg],
      contentEncryptionAlgorithms: [header.enc],
    })
    return Buffer.from(plaintext)
  }
  const { db, hashes } = summary.parse(
    JSON.parse((await open(manifest, trusted)).toString()),
  )
  assert(
    !db.objects.length &&
      db.rows.session === '[]' &&
      db.rows.verification === '[]',
  )
  const expected = required(db.rows)
  assert(Object.keys(hashes).length === expected.size)
  assert((await readdir(directory)).length === expected.size + 1)
  for (const name of expected.keys()) {
    const data = await open(name + '.jwe', hashes[name])
    db.objects.push({
      key: name,
      hash: digest(data),
      data: data.toString('base64'),
    })
  }
  verify(db)
  return db
}

export function snapshot(input: unknown, source: 'production' | 'drill') {
  const { names, ...data } = z
    .object({ names: z.array(z.string()) })
    .passthrough()
    .parse(input)
  assert.deepEqual(names.sort(), [...tables].sort())
  return schema.parse({
    ...data,
    source,
    format: 'winter-wishes/007/v1',
    objects: [],
  })
}
