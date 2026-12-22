import { database } from '../server/database.js'
import { admit } from '../server/budget.js'
import type { Database } from '../server/database.js'
import { credentials } from '../server/contracts.js'
import { reserve, uploadPart, readMedia } from '../server/media.js'
import { publications, visit } from '../server/publications.js'
import { manageInteractions } from '../server/interactions.js'
import { gifts } from '../server/gifts.js'
import { getSessionCookie } from 'better-auth/cookies'
import { createHash } from 'node:crypto'

let db: Database | undefined
const fail = (status: number, error: string) =>
  Response.json({ error }, { status })

async function readJson(request: Request) {
  if (
    request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !==
    'application/json'
  )
    return fail(415, 'invalid')
  const reader = request.body?.getReader()
  if (!reader) return fail(400, 'invalid')
  const chunks: Uint8Array[] = []
  let bytes = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    bytes += value.length
    if (bytes > 65536) {
      void reader.cancel()
      return fail(413, 'invalid')
    }
    chunks.push(value)
  }
  try {
    return {
      value: JSON.parse(
        new TextDecoder('utf8', { fatal: true }).decode(Buffer.concat(chunks)),
        (_, value) => {
          if (
            typeof value === 'string' &&
            (value.includes('\0') || /[\uD800-\uDFFF]/u.test(value))
          )
            throw new Error()
          return value
        },
      ) as unknown,
    }
  } catch {
    return fail(400, 'invalid')
  }
}

async function route(request: Request, { pool, auth, origin }: Database) {
  const op = new URL(request.url).searchParams.get('op')
  const headers = new Headers({
    origin,
    'content-type': 'application/json',
  })
  // The local preview binds only loopback. Ignore caller-supplied proxy headers.
  headers.set(
    'x-wishes-address',
    process.env.VERCEL
      ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() ||
          '127.0.0.1'
      : '127.0.0.1',
  )
  const reading =
    request.method === 'GET' && (op === 'session' || op === 'media')
  if (!reading && request.method !== 'POST') return fail(405, 'invalid')
  if (
    (!reading || request.headers.has('origin')) &&
    request.headers.get('origin') !== origin
  )
    return fail(403, 'forbidden')
  if (!(await admit(pool, headers.get('x-wishes-address')!, op)))
    return Response.json(
      { error: 'traffic' },
      { status: 429, headers: { 'Retry-After': '60' } },
    )
  if (
    op === 'visit' ||
    op === 'sharedMedia' ||
    op === 'openGift' ||
    op === 'respond'
  ) {
    const input =
      op === 'respond' ||
      (op === 'visit' && request.headers.has('content-type'))
        ? await readJson(request)
        : { value: {} }
    if (input instanceof Response) return input
    return visit(pool, request, op, input.value)
  }
  // Visitor operations above never resolve an application session.
  headers.set('cookie', request.headers.get('cookie') ?? '')
  if (
    op === 'inbox' ||
    op === 'publications' ||
    reading ||
    op === 'reserve' ||
    op === 'part' ||
    op === 'gifts' ||
    op === 'logout'
  ) {
    const session = await auth.api.getSession({ headers })
    const cookie = getSessionCookie(headers, { cookiePrefix: 'winter-wishes' })
    if (!cookie) return fail(401, 'anonymous')
    const fingerprint = createHash('sha256').update(cookie).digest('hex')
    if (!session) {
      const loggedOut = await pool.query(
        'SELECT 1 FROM wish_sign_out WHERE fingerprint=$1 AND expires_at>now()',
        [fingerprint],
      )
      return fail(401, loggedOut.rowCount ? 'signedOut' : 'expired')
    }
    const { id, email } = session.user
    const sessionId = session.session.id
    if (reading && op === 'session')
      return Response.json({
        id,
        email,
        sessionId,
        remainingMs: Math.max(
          0,
          session.session.expiresAt.getTime() - Date.now(),
        ),
      })
    // These are preconditions only. Authorization comes from the verified Cookie.
    const expected = request.headers.get('x-wishes-session')
    if (request.headers.get('x-wishes-user') !== id || expected !== sessionId)
      return fail(403, 'forbidden')
    if (op === 'media') return readMedia(pool, id, request)
    if (op === 'part') return uploadPart(pool, id, sessionId, request)
    const input = await readJson(request)
    if (input instanceof Response) return input
    if (op === 'reserve') return reserve(pool, id, sessionId, input.value)
    if (op === 'inbox') return manageInteractions(pool, id, input.value)
    if (op === 'publications') return publications(pool, id, input.value)
    if (op === 'gifts') return gifts(pool, id, input.value)
    // Record intent before revocation so a concurrent tab cannot mistake the
    // deletion for expiry. A valid session always takes precedence over this row.
    await pool.query(
      `WITH cleanup AS (DELETE FROM wish_sign_out WHERE expires_at<=now())
      INSERT INTO wish_sign_out(fingerprint,expires_at) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
      [fingerprint, session.session.expiresAt],
    )
    const result = await auth.handler(
      new Request(origin + '/api/auth/sign-out', {
        method: 'POST',
        headers,
        body: '{}',
      }),
    )
    if (result.status === 429) return fail(429, 'limited')
    // Better Auth may acknowledge sign-out after a failed database delete.
    if (!result.ok || (await auth.api.getSession({ headers })))
      return fail(503, 'unavailable')
    // Never expire a shared cookie here. A late response could erase a newer login.
    return Response.json({ ok: true })
  }
  if (op !== 'register' && op !== 'login') return fail(404, 'missing')
  const path = op === 'register' ? 'sign-up/email' : 'sign-in/email'
  const input = await readJson(request)
  if (input instanceof Response) return input
  const parsed = credentials.safeParse(input.value)
  if (!parsed.success) return fail(400, 'invalid')
  const body =
    op === 'register' ? { ...parsed.data, name: 'Creator' } : parsed.data
  const result = await auth.handler(
    new Request(origin + '/api/auth/' + path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
  )
  if (result.status === 429) return fail(429, 'limited')
  if (result.status >= 500) return fail(503, 'unavailable')
  if (!result.ok) return fail(result.status, 'credentials')
  // Keep the session token out of JavaScript, including the auth JSON response.
  const response = Response.json({ ok: true })
  for (const cookie of result.headers.getSetCookie())
    response.headers.append('set-cookie', cookie)
  return response
}

export default {
  async fetch(request: Request) {
    let response: Response
    try {
      db ??= database()
      response = await route(request, db)
    } catch {
      response = fail(503, 'unavailable')
    }
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Vercel-CDN-Cache-Control', 'no-store')
    response.headers.set('X-Content-Type-Options', 'nosniff')
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
    response.headers.set('Referrer-Policy', 'no-referrer')
    response.headers.set('Cross-Origin-Resource-Policy', 'same-origin')
    response.headers.set(
      'Content-Security-Policy',
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    )

    return response
  },
}
