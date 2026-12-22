import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { fileMegabytes } from '../src/memories/model.js'
import { audioSizeMiB } from '../src/music/resources.js'
import { partSize } from '../src/draft/media.js'
import { ownedTransaction } from './transaction.js'
import { storage } from './storage.js'
import { validateMedia } from './validateMedia.js'

const start = z.strictObject({
  kind: z.enum(['photo', 'audio']),
  bytes: z.int().positive(),
})
const id = z.uuidv4().refine((s) => s === s.toLowerCase())
const invalid = (status = 400, error = 'mediaInvalid') =>
  Response.json({ error }, { status })
const missing = () => invalid(404, 'mediaMissing')
export async function reserve(
  pool: Pool,
  owner: string,
  session: string,
  input: unknown,
) {
  const parsed = start.safeParse(input)
  if (!parsed.success) return invalid()
  const { kind, bytes } = parsed.data
  if (bytes > (kind === 'photo' ? fileMegabytes : audioSizeMiB) * 1024 ** 2)
    return invalid(413)
  storage()
  return ownedTransaction(pool, owner, async (db) => {
    const {
      rows: [usage],
    } = await db.query(
      `SELECT count(*) AS total, coalesce(sum(bytes),0) AS used,
 count(*) FILTER(WHERE created_at>now()-interval '1 minute') AS recent FROM wish_media WHERE owner_id=$1`,
      [owner],
    )
    if (usage.recent >= 40) return invalid(429, 'limited')
    if (usage.total >= 200 || Number(usage.used) + bytes > 512 * 1024 ** 2)
      return invalid(429, 'quota')
    const key = randomUUID()
    await db.query(
      'INSERT INTO wish_media(owner_id,id,kind,bytes,upload_session) VALUES($1,$2,$3,$4,$5)',
      [owner, key, kind, bytes, session],
    )
    return Response.json({ key })
  })
}

async function body(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return
  const chunks: Uint8Array[] = []
  let bytes = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > partSize) {
      void reader.cancel()
      return
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

export async function uploadPart(
  pool: Pool,
  owner: string,
  session: string,
  request: Request,
) {
  const key = request.headers.get('x-media-id')
  const offset = request.headers.get('x-media-offset')
  if (
    !id.safeParse(key).success ||
    !offset ||
    !/^\d{1,8}$/.test(offset) ||
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
      'application/octet-stream'
  )
    return invalid()
  const chunk = await body(request)
  if (!chunk?.length) return invalid(413)
  return ownedTransaction(pool, owner, async (db) => {
    const args = [owner, key]
    const where = ' WHERE owner_id=$1 AND id=$2'
    const {
      rows: [item],
    } = await db.query(
      `SELECT * FROM wish_media ${where} AND upload_session=$3 AND created_at>now()-interval '30 minutes' FOR UPDATE`,
      [...args, session],
    )
    if (!item) return missing()
    if (
      item.state !== 'pending' ||
      item.received !== Number(offset) ||
      chunk.length !== Math.min(partSize, item.bytes - item.received)
    )
      return invalid()
    const store = storage()
    const received = item.received + chunk.length
    if (received < item.bytes) {
      await store.write(item.id + '-' + item.received, chunk)
      await db.query('UPDATE wish_media SET received=$3,staged=true' + where, [
        ...args,
        received,
      ])
      return Response.json({ received })
    }
    const parts: Buffer[] = []
    for (let i = 0; i < item.received; i += partSize)
      parts.push(await store.read(item.id + '-' + i))
    const checked = await validateMedia(
      item.kind,
      parts.length ? Buffer.concat([...parts, chunk]) : chunk,
    )
    if (!checked) {
      await db.query("UPDATE wish_media SET state='failed'" + where, args)
      return invalid(422)
    }
    const extra = checked.bytes.length - item.bytes
    if (extra > 0) {
      const usage = await db.query(
        'SELECT sum(bytes) AS used FROM wish_media WHERE owner_id=$1',
        [owner],
      )
      if (Number(usage.rows[0].used) + extra > 512 * 1024 ** 2)
        return invalid(429, 'quota')
    }
    await store.write(item.id, checked.bytes)
    await db.query(
      "UPDATE wish_media SET state='ready',received=bytes,mime=$3,bytes=greatest(bytes,$4),touched_at=now()" +
        where,
      [...args, checked.mime, checked.bytes.length],
    )
    return Response.json({ received, key: item.id })
  })
}

export async function readMedia(pool: Pool, owner: string, request: Request) {
  const result = await prepareMedia(pool, owner, request)
  return typeof result === 'function' ? result() : result
}

export async function prepareMedia(
  pool: Pool | PoolClient,
  owner: string,
  request: Request,
  publication?: string,
) {
  const key = request.headers.get('x-media-id')
  if (!id.safeParse(key).success) return invalid()
  const {
    rows: [item],
  } = await pool.query(
    !publication
      ? "SELECT id,mime,kind,bytes FROM wish_media WHERE owner_id=$1 AND id=$2 AND state='ready'"
      : `SELECT m.id,m.mime,m.kind,m.bytes FROM wish_publication p
    JOIN wish_publication_media r ON (p.owner_id,p.id)=(r.owner_id,r.publication_id)
    JOIN wish_media m ON (m.owner_id,m.id)=(r.owner_id,r.media_id)
    WHERE p.owner_id=$1 AND m.id=$2 AND p.id=$3 AND p.revoked_at IS NULL AND m.state='ready'`,
    publication ? [owner, key, publication] : [owner, key],
  )
  if (!item) return missing()
  return () => streamMedia(item, request)
}
async function streamMedia(
  item: { id: string; kind: string; mime: string; bytes: number },
  request: Request,
) {
  const store = storage()
  const photo = item.kind === 'photo' ? await store.read(item.id) : undefined
  const size = photo?.length ?? Number(item.bytes)
  const range = request.headers.get('range')
  const headers = new Headers({
    'Content-Type': item.mime,
    'Accept-Ranges': 'bytes',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  let start = 0,
    end = size - 1
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]))
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]))
    }
    if (!match || start > end)
      return new Response(null, {
        status: 416,
        headers: { 'Content-Range': 'bytes */' + size },
      })
    headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  }
  const data = photo
    ? photo.subarray(start, end + 1)
    : await store.read(item.id, { start, end })
  if (data.length !== end - start + 1) throw Error('Incomplete media')
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(data)
      controller.close()
    },
  })
  return new Response(stream, { status: range ? 206 : 200, headers })
}
