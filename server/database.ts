import { betterAuth } from 'better-auth'
import { Pool } from 'pg'
import { attachDatabasePool } from '@vercel/functions'

export function database(migration = false) {
  const connectionString = migration
    ? process.env.DATABASE_URL_DIRECT
    : process.env.DATABASE_URL
  const secret = process.env.BETTER_AUTH_SECRET
  const origin = process.env.BETTER_AUTH_URL
  if (!connectionString || !secret || secret.length < 32 || !origin)
    throw new Error('Missing server configuration')
  const url = new URL(origin)
  const local = ['127.0.0.1', 'localhost'].includes(url.hostname)
  if (
    origin !== url.origin ||
    (url.protocol !== 'https:' &&
      (!local || process.env.VERCEL || url.protocol !== 'http:'))
  )
    throw new Error('Invalid authentication origin')
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 6000,
    idleTimeoutMillis: 10000,
    query_timeout: 12000,
  })
  pool.on('error', () => console.error('PostgreSQL connection unavailable'))
  if (!migration && process.env.VERCEL) attachDatabasePool(pool)
  const auth = betterAuth({
    database: pool,
    baseURL: origin,
    secret,
    trustedOrigins: [origin],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    session: {
      expiresIn: 7 * 86400,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    advanced: {
      cookiePrefix: 'winter-wishes',
      useSecureCookies: url.protocol === 'https:',
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', path: '/' },
      ipAddress: { ipAddressHeaders: ['x-wishes-address'] },
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        '/sign-in/email': { window: 60, max: 8 },
        '/sign-up/email': { window: 60, max: 5 },
      },
    },
    // Let the API boundary return a generic 503. Otherwise the underlying
    // router prints unexpected errors (including PostgreSQL details) to stderr.
    onAPIError: { throw: true },
    logger: { disabled: true },
  })
  return { pool, auth, origin }
}
export type Database = ReturnType<typeof database>
