import type { Pool, PoolClient } from 'pg'
import { releaseMedia } from './sharePolicy'
import { storage } from './storage'
import { ownedTransaction } from './transaction'
import { partSize } from '../src/draft/media'

const unused = `touched_at<now()-interval '24 hours' AND NOT EXISTS
 (SELECT FROM wish_gift_media r WHERE r.owner_id=m.owner_id AND r.media_id=m.id) AND NOT EXISTS (SELECT FROM wish_publication_media r WHERE r.owner_id=m.owner_id AND r.media_id=m.id)`
export async function backlog(pool: PoolClient) {
  const {
    rows: [row],
  } = await pool.query(`SELECT
    (SELECT count(*)::int FROM wish_share_policy s WHERE expires_at<=now()
      AND EXISTS (SELECT FROM wish_publication_media r WHERE
      (r.owner_id,r.publication_id)=(s.owner_id,s.id))) AS expired,
    count(*)::int AS pending,
    coalesce(extract(epoch FROM now()-min(touched_at))::bigint,0)::text AS oldest
    FROM wish_media m WHERE (staged AND state<>'pending') OR (${unused})`)
  return {
    expired: Number(row.expired),
    pending: Number(row.pending),
    oldestSeconds: Number(row.oldest),
  }
}
export async function collect(pool: Pool | PoolClient) {
  const store = storage()
  const expired = await pool.query(`SELECT owner_id,id FROM wish_share_policy s
    WHERE expires_at<=now() AND EXISTS (SELECT FROM wish_publication_media r
    WHERE (r.owner_id,r.publication_id)=(s.owner_id,s.id)) ORDER BY expires_at LIMIT 100`)
  for (const { owner_id: owner, id } of expired.rows) {
    await ownedTransaction(pool, owner, async (db) => {
      const due = await db.query(
        'SELECT 1 FROM wish_share_policy WHERE owner_id=$1 AND id=$2 AND expires_at<=clock_timestamp() FOR UPDATE',
        [owner, id],
      )
      if (due.rowCount) await releaseMedia(db, owner, id)
    })
  }
  const { rows } = await pool.query(
    `SELECT owner_id,id FROM wish_media m WHERE (staged AND state<>'pending') OR (${unused}) ORDER BY touched_at LIMIT 100`,
  )
  let removed = 0
  for (const { owner_id: owner, id } of rows) {
    await ownedTransaction(pool, owner, async (db) => {
      const args = [owner, id]
      const {
        rows: [item],
      } = await db.query(
        `SELECT *,(${unused}) AS unused FROM wish_media m WHERE owner_id=$1 AND id=$2 FOR UPDATE`,
        args,
      )
      if (!item || (!item.unused && (!item.staged || item.state === 'pending')))
        return
      // Include possible files written just before a transaction rollback.
      for (let i = 0; i + partSize < item.bytes; i += partSize)
        await store.remove(id + '-' + i)
      if (item.unused) {
        // Commit the tombstone before deleting the object, so a database failure
        // can never leave an apparently ready but missing resource.
        await db.query(
          "UPDATE wish_media SET state='failed',staged=false WHERE owner_id=$1 AND id=$2",
          args,
        )
      } else
        await db.query(
          'UPDATE wish_media SET staged=false WHERE owner_id=$1 AND id=$2',
          args,
        )
    })
    const tombstone = await pool.query(
      "SELECT 1 FROM wish_media WHERE owner_id=$1 AND id=$2 AND state='failed' AND touched_at<now()-interval '24 hours'",
      [owner, id],
    )
    if (tombstone.rowCount) {
      await store.remove(id)
      await pool.query(
        "DELETE FROM wish_media WHERE owner_id=$1 AND id=$2 AND state='failed'",
        [owner, id],
      )
      removed++
    }
  }
  return removed
}
