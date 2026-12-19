import { z } from 'zod'
import type { Pool, PoolClient } from 'pg'
import { limits, type Switches } from '../src/draft/interactions.js'
import { fail } from './sharePolicy.js'
import { ownedTransaction } from './transaction.js'

const kind = z.enum(['reply', 'bottle', 'book'])
const cursor = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine(
    (s) => s.length < 19 || (s.length === 19 && s <= '9223372036854775807'),
  )
const guest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('read'), before: cursor.optional() }),
  z.strictObject({
    action: z.literal('send'),
    kind,
    signature: z
      .string()
      .max(40)
      .trim()
      .regex(/^[^\r\n]*$/),
    body: z.string().max(4000).trim().min(1),
    consent: z.boolean(),
    requestId: z.uuidv4().toLowerCase(),
  }),
])
const id = z.uuidv4().toLowerCase()
const ownerCommand = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('inbox'), id, before: cursor.optional() }),
  z.strictObject({
    action: z.literal('toggle'),
    id,
    kind,
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.enum(['approve', 'hide', 'delete']),
    id,
    seq: cursor,
  }),
])

async function read(
  db: PoolClient,
  args: string[],
  settings: Switches,
  owner: boolean,
  before?: string,
) {
  const { reply, bottle, book } = settings
  if (!owner && !book) return Response.json({ reply, bottle, book, items: [] })
  const { rows } = await db.query(
    `SELECT seq,signature,body,created_at AS "createdAt" ${owner ? ',kind,state' : ''}
 FROM wish_interaction WHERE owner_id=$1 AND publication_id=$2
 AND ${owner ? "state<>'deleted'" : "kind='book' AND consent AND state='visible'"}
 AND ($3::bigint IS NULL OR seq<$3) ORDER BY seq DESC LIMIT 21`,
    [...args, before],
  )
  const items = rows.slice(0, 20)
  return Response.json({
    reply,
    bottle,
    book,
    before: rows.length > 20 ? items[19].seq : undefined,
    items: owner
      ? items
      : items.map(({ signature, body, createdAt }) => ({
          signature,
          body,
          createdAt,
        })),
  })
}

// authorize holds the publication and policy locks through COMMIT. This
// serializes the receipt lookup and rolling quota with the insert and toggles.
export async function respond(
  db: PoolClient,
  args: string[],
  settings: Switches,
  input: unknown,
) {
  const parsed = guest.safeParse(input)
  if (!parsed.success) return fail('invalid', 400)
  const cmd = parsed.data
  if (cmd.action === 'read') return read(db, args, settings, false, cmd.before)
  const { kind, signature, body, requestId, consent } = cmd
  if (body.length > limits[kind] || (kind !== 'book' && consent))
    return fail('invalid', 400)
  if (!settings[kind]) return fail('disabled', 403)
  const {
    rows: [prior],
  } = await db.query(
    'SELECT kind,signature,body,consent FROM wish_interaction WHERE owner_id=$1 AND publication_id=$2 AND request_id=$3',
    [...args, requestId],
  )
  if (prior) {
    if (
      prior.kind !== kind ||
      prior.signature !== signature ||
      prior.body !== body ||
      prior.consent !== consent
    )
      return fail('duplicate', 409)
    return Response.json({ sent: true })
  }
  const recent = await db.query(
    `SELECT 1 FROM wish_interaction WHERE owner_id=$1 AND publication_id=$2
 AND created_at>statement_timestamp()-interval '1 minute' LIMIT 10`,
    args,
  )
  if (recent.rowCount === 10) return fail('limited', 429)
  // Include deleted receipts. A full mailbox still allows moderation and replay.
  if (
    (
      await db.query(
        'SELECT 1 FROM wish_interaction WHERE owner_id=$1 AND publication_id=$2 OFFSET 999 LIMIT 1',
        args,
      )
    ).rowCount
  )
    return fail('full', 429)
  await db.query(
    `INSERT INTO wish_interaction(owner_id,publication_id,request_id,kind,signature,body,consent,state)
 VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      ...args,
      requestId,
      kind,
      signature,
      body,
      consent,
      consent ? 'pending' : 'private',
    ],
  )
  return Response.json({ sent: true })
}

export async function manageInteractions(
  pool: Pool,
  owner: string,
  input: unknown,
) {
  const parsed = ownerCommand.safeParse(input)
  if (!parsed.success) return fail('invalid', 400)
  const cmd = parsed.data
  const args = [owner, cmd.id]
  return ownedTransaction(pool, owner, async (db) => {
    const {
      rows: [settings],
    } = await db.query(
      'SELECT reply,bottle,book FROM wish_share_policy WHERE owner_id=$1 AND id=$2 FOR UPDATE',
      args,
    )
    if (!settings) return fail()
    if (cmd.action === 'inbox')
      return read(db, args, settings, true, cmd.before)
    if (cmd.action === 'toggle') {
      settings[cmd.kind] = cmd.enabled
      await db.query(
        'UPDATE wish_share_policy SET reply=$3,bottle=$4,book=$5 WHERE owner_id=$1 AND id=$2',
        [...args, settings.reply, settings.bottle, settings.book],
      )
    } else {
      const update =
        cmd.action === 'delete'
          ? "state='deleted',body=NULL,signature='',consent=false"
          : cmd.action === 'approve'
            ? "state='visible'"
            : "state='hidden'"
      const changed = await db.query(
        `UPDATE wish_interaction SET ${update} WHERE owner_id=$1 AND publication_id=$2 AND seq=$3 AND state<>'deleted'
 ${cmd.action === 'delete' ? '' : "AND kind='book' AND consent"}`,
        [...args, cmd.seq],
      )
      if (!changed.rowCount) return fail()
    }
    return read(db, args, settings, true)
  })
}
