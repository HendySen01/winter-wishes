import { randomBytes } from 'node:crypto'
import type { PoolClient } from 'pg'
import { afterEach, expect, it, vi } from 'vitest'
import { authorize, matches, protect } from './sharePolicy'

afterEach(() => vi.unstubAllEnvs())
it('expires an issued grant at the server clock boundary even if the client has not advanced', async () => {
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(40).toString('hex'))
  let at = new Date('2026-12-19T04:00:00.000Z')
  const db = {
    query: async (sql: string) => ({
      rows: [
        sql.includes('clock_timestamp')
          ? { at }
          : { owner_id: 'owner', id: 'gift', version: 1 },
      ],
    }),
  } as unknown as PoolClient
  const issued = await authorize(db, 'digest', 'visit', null, {})
  if (issued instanceof Response || !issued.grant) throw Error()
  const check = () => authorize(db, 'digest', 'sharedMedia', issued.grant!, {})
  at = new Date('2026-12-19T04:29:59.999Z')
  expect(await check()).toHaveProperty('args')
  at = new Date('2026-12-19T04:30:00.000Z')
  expect(await check()).toHaveProperty('status', 401)
})
it('salts the same Unicode password independently and checks exact input', async () => {
  const secret = '冬日里的礼物 🎁'
  const hash = await protect(secret)
  expect(hash).toBeTruthy()
  expect(await protect(secret)).not.toEqual(hash)
  expect(await matches(secret, hash)).toBe(true)
  expect(await matches(secret + ' ', hash)).toBe(false)
})
