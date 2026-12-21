import type { Pool, PoolClient } from 'pg'

// All reference changes, quota reservations and collection use this same lock.
// READ COMMITTED takes a fresh snapshot after waiting for another writer.
export async function ownedTransaction<T>(
  pool: Pool | PoolClient,
  owner: string,
  run: (db: PoolClient) => Promise<T>,
) {
  return transaction(pool, async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 503))', [
      owner,
    ])
    return run(db)
  })
}

export async function transaction<T>(
  pool: Pool | PoolClient,
  run: (db: PoolClient) => Promise<T>,
) {
  // Offline maintenance already holds the session lock on its own client.
  const db = 'release' in pool ? pool : await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await run(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    if (db !== pool) db.release()
  }
}
