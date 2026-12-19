import { createHash, createHmac, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Pool } from 'pg'
import { z } from 'zod'
import { validDraft } from './contracts'
import { ownedTransaction } from './transaction'
import { readMedia } from './media'
import { normalizeDraft, type WishDraft } from '../src/draft/model'
import { hasLocalMedia, type GiftSnapshot } from '../src/draft/cloud'

const id = z.uuidv4().toLowerCase()
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({ action: z.literal('link'), id }),
  z.strictObject({ action: z.literal('revoke'), id }),
  z.strictObject({
    action: z.literal('publish'),
    id,
    revision: z.int().positive(),
    requestId: id,
  }),
])
const fail = (error = 'missing', status = 404) =>
  Response.json({ error }, { status })
const token = (id: string) =>
  createHmac('sha256', process.env.BETTER_AUTH_SECRET!)
    .update('winter-wishes/share/v1/' + id)
    .digest('base64url')
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const fields =
  'id,name,revision,published_at AS "publishedAt",revoked_at AS "revokedAt"'
function snapshot(
  snapshotId: string,
  sourceRevision: number,
  draft: WishDraft,
): GiftSnapshot {
  const items = draft.memories.items.map((item) => {
    const { kind, key } = item.asset
    if (kind === 'session') throw Error()
    const asset = kind === 'stored' ? { kind, key, version: 1 } : { kind, key }
    return { ...item, asset }
  })
  const original = draft.music.track
  if (original.kind === 'session') throw Error()
  const track =
    original.kind === 'builtin'
      ? original
      : { kind: 'stored' as const, key: original.key, version: 1 }
  return {
    snapshotId,
    sourceRevision,
    content: {
      ...draft,
      memories: { ...draft.memories, items },
      music: { ...draft.music, track },
    },
    assets: [...items.map((item) => item.asset), track],
  }
}

export async function publications(pool: Pool, owner: string, input: unknown) {
  const parsed = command.safeParse(input)
  if (!parsed.success) return fail('invalid', 400)
  const cmd = parsed.data
  if (cmd.action === 'list')
    return Response.json(
      (
        await pool.query(
          'SELECT ' +
            fields +
            ' FROM wish_publication WHERE owner_id=$1 ORDER BY published_at DESC',
          [owner],
        )
      ).rows,
    )
  const args = [owner, cmd.id]
  return ownedTransaction(pool, owner, async (db) => {
    if (cmd.action === 'link') {
      const {
        rows: [row],
      } = await db.query(
        'SELECT digest FROM wish_publication WHERE owner_id=$1 AND id=$2 AND revoked_at IS NULL',
        args,
      )
      if (!row) return fail()
      const credential = token(cmd.id)
      return hash(credential) === row.digest
        ? Response.json({ credential })
        : fail('unsupported', 410)
    }
    if (cmd.action === 'revoke') {
      const found = await db.query(
        'UPDATE wish_publication SET revoked_at=coalesce(revoked_at,clock_timestamp()) WHERE owner_id=$1 AND id=$2',
        args,
      )
      if (!found.rowCount) return fail()
      await db.query(
        `WITH released AS (DELETE FROM wish_publication_media WHERE owner_id=$1 AND publication_id=$2 RETURNING media_id)
 UPDATE wish_media SET touched_at=clock_timestamp() WHERE owner_id=$1 AND id IN (SELECT media_id FROM released)`,
        args,
      )
      return Response.json({ revoked: true })
    }
    const {
      rows: [prior],
    } = await db.query(
      'SELECT ' +
        fields +
        ',source_id FROM wish_publication WHERE owner_id=$1 AND request_id=$2',
      [owner, cmd.requestId],
    )
    if (prior) {
      const { source_id, ...receipt } = prior
      return source_id === cmd.id && prior.revision === cmd.revision
        ? Response.json(receipt)
        : fail('conflict', 409)
    }
    const {
      rows: [gift],
    } = await db.query(
      'SELECT draft,name,revision FROM wish_gift WHERE owner_id=$1 AND id=$2 FOR UPDATE',
      args,
    )
    if (!gift) return fail()
    if (gift.revision !== cmd.revision) return fail('conflict', 409)
    const draft = gift.draft
    if (!validDraft(draft)) return fail('unsupported', 422)
    if (hasLocalMedia(draft)) return fail('unlinked', 422)
    if (!draft.card.title.trim() || !draft.card.message.trim())
      return fail('incomplete', 422)
    const frozen = snapshot(randomUUID(), cmd.revision, draft)
    const refs = new Map<string, string>()
    for (const [i, asset] of frozen.assets.entries()) {
      if (asset.kind !== 'stored') continue
      if (refs.has(asset.key)) return fail('invalid', 422)
      refs.set(asset.key, i === frozen.assets.length - 1 ? 'audio' : 'photo')
    }
    const { rows } = await db.query(
      `SELECT m.id,m.kind FROM wish_gift_media r JOIN wish_media m ON (m.owner_id,m.id)=(r.owner_id,r.media_id)
 WHERE r.owner_id=$1 AND r.gift_id=$2 AND m.state='ready'`,
      args,
    )
    if (
      rows.length !== refs.size ||
      rows.some((r) => refs.get(r.id) !== r.kind)
    )
      return fail('mediaMissing', 422)
    const result = await db.query(
      `INSERT INTO wish_publication(owner_id,source_id,id,request_id,revision,name,snapshot,digest)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING ` + fields,
      [
        ...args,
        frozen.snapshotId,
        cmd.requestId,
        cmd.revision,
        gift.name,
        frozen,
        hash(token(frozen.snapshotId)),
      ],
    )
    await db.query(
      'INSERT INTO wish_publication_media(owner_id,publication_id,media_id) SELECT $1,$2,unnest($3::uuid[])',
      [owner, frozen.snapshotId, [...refs.keys()]],
    )
    return Response.json(result.rows[0])
  })
}

export async function visit(pool: Pool, request: Request, media: boolean) {
  const credential = request.headers
    .get('authorization')
    ?.match(/^Bearer ([\w-]{43})$/)?.[1]
  if (!credential) return fail()
  const digest = hash(credential)
  if (media) return readMedia(pool, { digest }, request)
  const {
    rows: [row],
  } = await pool.query(
    'SELECT id,revision,snapshot FROM wish_publication WHERE digest=$1 AND revoked_at IS NULL',
    [digest],
  )
  if (!row) return fail()
  const draft = normalizeDraft(row.snapshot.content)
  if (
    !validDraft(draft) ||
    hasLocalMedia(draft) ||
    !isDeepStrictEqual(row.snapshot, snapshot(row.id, row.revision, draft))
  )
    return fail('unsupported', 410)
  return Response.json(row.snapshot)
}
