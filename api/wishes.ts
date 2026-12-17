import { database } from '../server/database'
import type { Database } from '../server/database'
import { credentials } from '../server/contracts'
import { gifts } from '../server/gifts'

let db: Database | undefined
const fail = (status: number, error: string) =>
  Response.json({ error }, { status })

async function readJson(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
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
    cookie: request.headers.get('cookie') ?? '',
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
  if (request.method === 'GET' && op === 'session') {
    const session = await auth.api.getSession({ headers })
    if (!session)
      return fail(
        401,
        headers.get('cookie')?.includes('winter-wishes.session_token=')
          ? 'expired'
          : 'anonymous',
      )
    return Response.json({ id: session.user.id, email: session.user.email })
  }
  if (request.method !== 'POST') return fail(405, 'invalid')
  if (request.headers.get('origin') !== origin) return fail(403, 'forbidden')
  const input = await readJson(request)
  if (input instanceof Response) return input
  if (op === 'gifts') {
    const session = await auth.api.getSession({ headers })
    if (!session) return fail(401, 'expired')
    // A stale tab must never import an old draft into a different signed-in account.
    if (request.headers.get('x-wishes-user') !== session.user.id)
      return fail(403, 'forbidden')
    return gifts(pool, session.user.id, input.value)
  }
  if (op !== 'register' && op !== 'login' && op !== 'logout')
    return fail(404, 'missing')
  const path =
    op === 'register'
      ? 'sign-up/email'
      : op === 'login'
        ? 'sign-in/email'
        : 'sign-out'
  let body = {}
  if (op !== 'logout') {
    const parsed = credentials.safeParse(input.value)
    if (!parsed.success) return fail(400, 'invalid')
    body = op === 'register' ? { ...parsed.data, name: 'Creator' } : parsed.data
  }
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
    response.headers.set('X-Content-Type-Options', 'nosniff')
    return response
  },
}
