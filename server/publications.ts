import { createHash, createHmac, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Pool } from 'pg'
import { z } from 'zod'
import { respond } from './interactions.js'
import { validDraft } from './contracts.js'
import { ownedTransaction, transaction } from './transaction.js'
import {
  authorize,
  fail,
  protect,
  matches,
  policy,
  releaseMedia,
} from './sharePolicy.js'
import { prepareMedia } from './media.js'
import { normalizeDraft, type WishDraft } from '../src/draft/model.js'
import { hasLocalMedia, type GiftSnapshot } from '../src/draft/cloud.js'

const id = z.uuidv4().toLowerCase()
const command = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('list') }),
  z.strictObject({
    action: z.literal('policy'),
    id,
    version: z.int().positive(),
    policy,
  }),
  z.strictObject({ action: z.literal('link'), id }),
  z.strictObject({ action: z.literal('revoke'), id }),
  z.strictObject({
    action: z.literal('publish'),
    id,
    revision: z.int().positive(),
    requestId: id,
    policy: policy.optional(),
  }),
])
const token = (id: string) =>
  createHmac('sha256', process.env.BETTER_AUTH_SECRET!)
    .update('winter-wishes/share/v1/' + id)
    .digest('base64url')
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const summary = `SELECT id,name,revision,published_at AS "publishedAt",revoked_at AS "revokedAt",
 version,opens_at AS "opensAt", expires_at AS "expiresAt",opened_at AS "openedAt",
 password_hash IS NOT NULL AS protected,coalesce(expires_at<=clock_timestamp(),false) AS expired
 FROM wish_publication JOIN wish_share_policy USING(owner_id,id) WHERE owner_id=$1`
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
      (await pool.query(summary + ' ORDER BY published_at DESC', [owner])).rows,
    )
  const args = [owner, cmd.id]
  return ownedTransaction(pool, owner, async (db) => {
    if (cmd.action === 'link') {
      const {
        rows: [row],
      } = await db.query(
        'SELECT digest FROM wish_publication JOIN wish_share_policy USING(owner_id,id) WHERE owner_id=$1 AND id=$2 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>clock_timestamp())',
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
      await releaseMedia(db, owner, cmd.id)
      return Response.json({ revoked: true })
    }
    const { opensAt, expiresAt, password } = cmd.policy ?? {
      opensAt: null,
      expiresAt: null,
      password: null,
    }
    if (opensAt && expiresAt && opensAt >= expiresAt)
      return fail('badDates', 400)
    if (cmd.action === 'policy') {
      const {
        rows: [row],
      } = await db.query(
        `SELECT version FROM wish_publication JOIN wish_share_policy s USING(owner_id,id)
        WHERE owner_id=$1 AND id=$2 AND revoked_at IS NULL FOR UPDATE OF s`,
        args,
      )
      if (!row) return fail()
      if (row.version !== cmd.version) return fail('policyConflict', 409)
      const updated = await db.query(
        `UPDATE wish_share_policy SET opens_at=$3,expires_at=$4,
        password_hash=CASE WHEN $5 THEN $6 ELSE password_hash END,
        failures=0,window_start=NULL,version=version+1
        WHERE owner_id=$1 AND id=$2 AND (expires_at IS NULL OR expires_at>clock_timestamp())
        AND ($4::timestamptz IS NULL OR $4>clock_timestamp())`,
        [
          ...args,
          opensAt,
          expiresAt,
          password !== undefined,
          await protect(password),
        ],
      )
      if (!updated.rowCount) return fail('badDates', 400)
      return Response.json({ updated: true })
    }
    const {
      rows: [prior],
    } = await db.query(
      'SELECT id,source_id,revision,version,opens_at,expires_at,password_hash FROM wish_publication JOIN wish_share_policy USING(owner_id,id) WHERE owner_id=$1 AND request_id=$2',
      [owner, cmd.requestId],
    )
    const receipt = async (id: string) =>
      Response.json(
        (await db.query(summary + ' AND id=$2', [owner, id])).rows[0],
      )
    if (prior) {
      if (
        prior.source_id !== cmd.id ||
        prior.revision !== cmd.revision ||
        prior.version !== 1 ||
        (prior.opens_at?.toISOString() ?? null) !== opensAt ||
        (prior.expires_at?.toISOString() ?? null) !== expiresAt ||
        !(await matches(password, prior.password_hash))
      )
        return fail('receiptConflict', 409)
      return receipt(prior.id)
    }
    if (
      (
        await db.query(
          'SELECT 1 FROM wish_publication WHERE owner_id=$1 OFFSET 199 LIMIT 1',
          [owner],
        )
      ).rowCount
    )
      return fail('historyFull', 429)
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
    const passwordHash = await protect(password)
    if (
      expiresAt &&
      !(
        await db.query('SELECT 1 WHERE $1::timestamptz>clock_timestamp()', [
          expiresAt,
        ])
      ).rowCount
    )
      return fail('badDates', 400)
    await db.query(
      `INSERT INTO wish_publication(owner_id,source_id,id,request_id,revision,name,snapshot,digest)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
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
    await db.query(
      'INSERT INTO wish_share_policy(owner_id,id,opens_at,expires_at,password_hash) VALUES($1,$2,$3,$4,$5)',
      [owner, frozen.snapshotId, opensAt, expiresAt, passwordHash],
    )
    return receipt(frozen.snapshotId)
  })
}

export async function visit(
  pool: Pool,
  request: Request,
  op: 'visit' | 'sharedMedia' | 'openGift' | 'respond',
  input: unknown,
) {
  const credential = request.headers
    .get('authorization')
    ?.match(/^Bearer ([\w-]{43})$/)?.[1]
  if (!credential) return fail()
  const digest = hash(credential)
  const result = await transaction(pool, async (db) => {
    const permission = await authorize(
      db,
      digest,
      op,
      request.headers.get('x-wishes-grant'),
      input,
      !request.headers.has('cookie'),
    )
    if (permission instanceof Response) return permission
    if (op === 'respond')
      return respond(db, permission.args, permission.settings!, input)
    if (op === 'sharedMedia')
      return prepareMedia(db, permission.args[0], request, permission.args[1])
    const {
      rows: [row],
    } = await db.query(
      'SELECT id,revision,snapshot FROM wish_publication WHERE owner_id=$1 AND id=$2',
      permission.args,
    )
    const draft = normalizeDraft(row.snapshot.content)
    if (
      !validDraft(draft) ||
      hasLocalMedia(draft) ||
      !isDeepStrictEqual(row.snapshot, snapshot(row.id, row.revision, draft))
    )
      return fail('unsupported', 410)
    return Response.json(row.snapshot, {
      headers: { 'X-Wishes-Grant': permission.grant! },
    })
  })
  return typeof result === 'function' ? result() : result
}
