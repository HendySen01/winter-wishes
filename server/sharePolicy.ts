import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import type { PoolClient } from 'pg'
import { z } from 'zod'

const instant = z.iso
  .datetime({ precision: 3 })
  .refine(
    (s) => Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s,
  )
export const policy = z.strictObject({
  opensAt: instant.nullable(),
  expiresAt: instant.nullable(),
  // Missing on edit preserves the existing hash. Null explicitly clears it.
  password: z
    .string()
    .min(8)
    .max(128)
    .refine((s) => !!s.trim())
    .nullable()
    .optional(),
})
export const fail = (error = 'missing', status = 404) =>
  Response.json({ error }, { status })

async function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      32,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    )
  })
}
export async function protect(password?: string | null) {
  if (!password) return null
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await derive(password, salt)).toString('hex')
}
export async function matches(
  password: string | null | undefined,
  hash: string | null,
) {
  if (!password || !hash) return !password && !hash
  const [salt, key] = hash.split(':')
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, 'hex'))
}

function sign(digest: string, version: number, end: number) {
  return createHmac('sha256', process.env.BETTER_AUTH_SECRET!)
    .update(['winter-wishes/visitor/v1', digest, version, end].join('/'))
    .digest('base64url')
}

// Lock before sampling the clock. Password edits, revoke and simultaneous
// attempts cannot slip between the decision and the protected operation.
export async function authorize(
  db: PoolClient,
  digest: string,
  op: 'visit' | 'openGift' | 'sharedMedia' | 'respond',
  grant: string | null,
  input: unknown,
  allowLegacyMedia = false,
) {
  const {
    rows: [row],
  } = await db.query(
    `SELECT s.* FROM wish_publication p JOIN wish_share_policy s USING(owner_id,id)
     WHERE p.digest=$1 AND p.revoked_at IS NULL FOR SHARE OF p FOR UPDATE OF s`,
    [digest],
  )
  if (!row) return fail()
  const args = [row.owner_id, row.id]
  const now = async () =>
    (await db.query('SELECT clock_timestamp() AS at')).rows[0].at as Date
  let at = await now()
  if (row.expires_at && row.expires_at <= at) return fail('linkExpired', 410)
  if (row.opens_at && row.opens_at > at)
    return Response.json(
      { error: 'waiting', opensAt: row.opens_at, serverTime: at },
      { status: 425 },
    )

  if (op === 'visit') {
    const parsed = z
      .strictObject({ password: z.string().min(1).max(128).optional() })
      .safeParse(input)
    if (!parsed.success) return fail('invalid', 400)
    if (row.password_hash) {
      if (!parsed.data.password) return fail('locked', 401)
      const fresh =
        !row.window_start || at.getTime() - row.window_start.getTime() >= 60000
      if (!fresh && row.failures >= 5) return fail('limited', 429)
      const correct = await matches(parsed.data.password, row.password_hash)
      at = await now()
      if (row.expires_at && row.expires_at <= at)
        return fail('linkExpired', 410)
      if (!correct) {
        await db.query(
          'UPDATE wish_share_policy SET failures=$3,window_start=$4 WHERE owner_id=$1 AND id=$2',
          [
            ...args,
            fresh ? 1 : row.failures + 1,
            fresh ? at : row.window_start,
          ],
        )
        return fail('wrongPassword', 401)
      }
    }
    const end = at.getTime() + 30 * 60000
    return { args, grant: end + '.' + sign(digest, row.version, end) }
  }
  // Legacy passwordless media clients only carry the original link.
  if (
    !allowLegacyMedia ||
    grant !== null ||
    row.password_hash ||
    op !== 'sharedMedia'
  ) {
    const parts = grant?.match(/^(\d{13})\.([\w-]{43})$/)
    if (
      !parts ||
      Number(parts[1]) <= at.getTime() ||
      !timingSafeEqual(
        Buffer.from(parts[2]),
        Buffer.from(sign(digest, row.version, Number(parts[1]))),
      )
    )
      return fail('reauthorize', 401)
  }
  if (op === 'openGift') {
    await db.query(
      'UPDATE wish_share_policy SET opened_at=$3 WHERE owner_id=$1 AND id=$2 AND opened_at IS NULL',
      [...args, at],
    )
    return Response.json({ opened: true })
  }
  if (op === 'respond' && !row.opened_at) return fail('unopened', 403)
  if (op === 'respond')
    return {
      args,
      settings: { reply: row.reply, bottle: row.bottle, book: row.book },
    }
  return { args }
}

export async function releaseMedia(db: PoolClient, owner: string, id: string) {
  await db.query(
    `WITH released AS (DELETE FROM wish_publication_media WHERE owner_id=$1 AND publication_id=$2 RETURNING media_id)
     UPDATE wish_media SET touched_at=clock_timestamp() WHERE owner_id=$1 AND id IN (SELECT media_id FROM released)`,
    [owner, id],
  )
}
