import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { CompactEncrypt, compactDecrypt, importSPKI, importPKCS8 } from 'jose'
import { z } from 'zod'
import type { PoolClient } from 'pg'
import { partSize } from '../../src/draft/media'
import { readdir, readFile } from 'node:fs/promises'

export const tables = [
  'user',
  'account',
  'session',
  'verification',
  'rateLimit',
  'wish_migrations',
  'wish_gift',
  'wish_media',
  'wish_gift_media',
  'wish_publication',
  'wish_publication_media',
  'wish_share_policy',
  'wish_interaction',
  'wish_budget',
  'wish_sign_out',
] as const
const maxBytes = 28 * 1024 ** 2
const alg = 'RSA-OAEP-256'
const enc = 'A256GCM'
export const digest = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex')
export const schema = z.strictObject({
  format: z.literal('winter-wishes/007/v1'),
  at: z.iso.datetime(),
  source: z.enum(['drill', 'production']),
  rows: z.record(z.enum(tables), z.string()),
  sequence: z.strictObject({
    last_value: z.string().regex(/^\d+$/),
    is_called: z.boolean(),
  }),
  objects: z.array(
    z.strictObject({
      key: z.string().regex(/^[0-9a-f-]{36}(-\d+)?$/),
      data: z.string(),
      hash: z.string().regex(/^[0-9a-f]{64}$/),
    }),
  ),
})
export type Archive = z.infer<typeof schema>
type Media = {
  id: string
  owner_id: string
  state: string
  kind: string
  bytes: number
  received: number
  staged: boolean
}

export function required(rows: Archive['rows']) {
  const files = new Map<string, number>()
  const records = JSON.parse(rows.wish_media) as Media[]
  const ready = new Map(
    records.filter((m) => m.state === 'ready').map((m) => [m.id, m.owner_id]),
  )
  for (const table of ['wish_gift_media', 'wish_publication_media'] as const)
    for (const ref of JSON.parse(rows[table]))
      assert(
        ready.has(ref.media_id) && ready.get(ref.media_id) === ref.owner_id,
      )
  for (const media of records) {
    assert(z.uuidv4().safeParse(media.id).success)
    if (media.state === 'failed') continue
    if (media.state === 'ready')
      files.set(media.id, media.kind === 'audio' ? media.bytes : 0)
    // A pending upload owns every committed part. For finished uploads the last part was never staged.
    if (media.staged)
      for (
        let i = 0;
        i + partSize < media.bytes && i < media.received;
        i += partSize
      )
        files.set(media.id + '-' + i, partSize)
  }
  return files
}
export function verify(archive: Archive) {
  const expected = required(archive.rows)
  assert.equal(archive.objects.length, expected.size)
  for (const item of archive.objects) {
    const n = expected.get(item.key),
      data = Buffer.from(item.data, 'base64')
    assert(
      n !== undefined &&
        data.length > 0 &&
        (!n || n === data.length) &&
        digest(data) === item.hash,
    )
    expected.delete(item.key)
  }
  assert.equal(expected.size, 0)
}
export async function capture(
  db: PoolClient,
  source: Archive['source'],
  read: (key: string) => Promise<Buffer>,
  inventory: () => Promise<string[]>,
) {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  try {
    const {
      rows: [{ at }],
    } = await db.query('SELECT current_timestamp AS at')
    const names = await db.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public'",
    )
    assert.deepEqual(
      names.rows.map((x) => x.tablename).sort(),
      [...tables].sort(),
    )
    const rows = {} as Archive['rows']
    let used = 0
    for (const name of tables) {
      // Recovery always requires a fresh login. Do not export bearer tokens.
      if (name === 'session' || name === 'verification') {
        rows[name] = '[]'
        continue
      }
      const result = await db.query(
        `SELECT CASE WHEN octet_length(data)<=$1 THEN data END AS records FROM
   (SELECT coalesce(json_agg(t),'[]')::text AS data FROM public."${name}" t) s`,
        [maxBytes - used],
      )
      rows[name] = result.rows[0].records
      assert(typeof rows[name] === 'string')
      used += Buffer.byteLength(rows[name])
      assert(used <= maxBytes)
    }
    const dir = new URL('../../server/migrations/', import.meta.url)
    const ledger = JSON.parse(rows.wish_migrations)
    const migrations = (await readdir(dir)).filter((n) => n.endsWith('.sql'))
    assert(ledger.length === 7 && migrations.length === 7)
    for (const name of migrations) {
      const sql = (await readFile(new URL(name, dir), 'utf8')).replaceAll(
        '\r\n',
        '\n',
      )
      assert(
        ledger.some(
          (r: { name: string; checksum: string }) =>
            r.name === name && r.checksum === digest(sql),
        ),
      )
    }
    const sequence = (
      await db.query(
        'SELECT last_value::text,is_called FROM public.wish_interaction_seq_seq',
      )
    ).rows[0]
    const files = required(rows)
    // A failed tombstone can legitimately have zero or more objects while GC
    // retries. Never copy withdrawn payloads into a new recovery point.
    const discarded = new Set<string>()
    for (const m of JSON.parse(rows.wish_media) as Media[])
      if (m.state === 'failed') {
        discarded.add(m.id)
        for (let i = 0; i + partSize < m.bytes; i += partSize)
          discarded.add(m.id + '-' + i)
      }
    const listed = (await inventory()).filter((k) => !discarded.has(k))
    assert.deepEqual(listed.sort(), [...files.keys()].sort())
    const objects: Archive['objects'] = []
    for (const key of files.keys()) {
      const bytes = await read(key)
      used += bytes.length
      assert(used <= maxBytes)
      objects.push({ key, data: bytes.toString('base64'), hash: digest(bytes) })
    }
    const result = schema.parse({
      format: 'winter-wishes/007/v1',
      at: at.toISOString(),
      source,
      rows,
      sequence,
      objects,
    })
    verify(result)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  }
}
export async function encrypt(archive: Archive, publicPem: string) {
  verify(archive)
  const key = await importSPKI(publicPem, alg)
  assert((key.algorithm as RsaKeyAlgorithm).modulusLength >= 3072)
  const packed = JSON.stringify(archive)
  assert(Buffer.byteLength(packed) <= 64 * 1024 ** 2)
  const ciphertext = await new CompactEncrypt(gzipSync(packed))
    .setProtectedHeader({ alg, enc })
    .encrypt(key)
  assert(ciphertext.length <= maxBytes)
  return ciphertext
}
export async function decrypt(
  ciphertext: string,
  expectedDigest: string,
  privatePem: string,
) {
  assert(ciphertext.length <= maxBytes && digest(ciphertext) === expectedDigest)
  const { plaintext } = await compactDecrypt(
    ciphertext,
    await importPKCS8(privatePem, alg),
    {
      keyManagementAlgorithms: [alg],
      contentEncryptionAlgorithms: [enc],
    },
  )
  const archive = schema.parse(
    JSON.parse(
      gunzipSync(plaintext, { maxOutputLength: 64 * 1024 ** 2 }).toString(),
    ),
  )
  verify(archive)
  return archive
}
