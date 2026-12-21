import assert from 'node:assert/strict'
import type { PoolClient } from 'pg'
import { backlog, collect } from '../../server/collect'
import { ownedTransaction } from '../../server/transaction'

// A dedicated session holds this lock across tombstone commits and remote I/O.
// Discard the connection on failure. Do not use a transaction pooler.
export async function exclusive<T>(db: PoolClient, work: () => Promise<T>) {
  const result = await db.query('SELECT pg_try_advisory_lock(5700603) locked')
  if (!result.rows[0].locked) throw Error('maintenance already running')
  try {
    return await work()
  } finally {
    const released = await db.query(
      'SELECT pg_advisory_unlock(5700603) released',
    )
    assert(released.rows[0].released)
  }
}
export async function sweep(db: PoolClient) {
  const before = await backlog(db)
  const removed = await collect(db)
  const after = await backlog(db)
  return { before, removed, after }
}

// Offline only. Resolve and approve the owner and keep a separate deletion
// receipt before the first phase. No endpoint or application role may call this.
export async function erase(
  db: PoolClient,
  owner: string,
  phase: 'withdraw' | 'finish',
) {
  assert(owner.length > 0 && !owner.startsWith('!'))
  return ownedTransaction(db, owner, async (c) => {
    const marker = '!erased:' + owner
    const user = await c.query(
      'SELECT id,email FROM public."user" WHERE id IN ($1,$2) FOR UPDATE',
      [owner, marker],
    )
    if (!user.rowCount) return 'absent'
    assert.equal(user.rowCount, 1)
    const current = user.rows[0]
    const args = [current.id]
    if (current.id === marker) assert(current.email === marker)
    if (phase === 'finish') {
      assert(current.email === marker)
      for (const name of [
        'wish_media',
        'wish_gift',
        'wish_publication',
        'wish_interaction',
      ]) {
        assert.equal(
          (
            await c.query(
              `SELECT 1 FROM public.${name} WHERE owner_id=$1 LIMIT 1`,
              args,
            )
          ).rowCount,
          0,
        )
      }
      for (const name of ['account', 'session']) {
        assert.equal(
          (
            await c.query(
              `SELECT 1 FROM public."${name}" WHERE "userId"=$1 LIMIT 1`,
              args,
            )
          ).rowCount,
          0,
        )
      }
      await c.query('DELETE FROM public."user" WHERE id=$1', args)
      return 'removed'
    }
    assert.equal(phase, 'withdraw')
    if (current.id === marker) return 'withdrawn'
    // Guest operations hold a publication share lock through commit. Drain
    // those writers before taking the snapshot for the interaction DELETE.
    await c.query(
      'SELECT 1 FROM public.wish_publication WHERE owner_id=$1 FOR UPDATE',
      args,
    )
    await c.query('DELETE FROM public.verification WHERE identifier=$1', [
      current.email,
    ])
    await c.query('DELETE FROM public."session" WHERE "userId"=$1', args)
    await c.query('DELETE FROM public.account WHERE "userId"=$1', args)
    for (const table of [
      'wish_interaction',
      'wish_share_policy',
      'wish_publication_media',
      'wish_publication',
      'wish_gift_media',
      'wish_gift',
    ]) {
      await c.query(`DELETE FROM public.${table} WHERE owner_id=$1`, args)
    }
    // A stale login or authenticated write can outlive the owner lock. Remove
    // the original FK target while keeping files under a non-login identity.
    // Free the unique email first when replaying an older, in-place marker.
    if (current.email === marker)
      await c.query('UPDATE public."user" SET email=$2 WHERE id=$1', [
        owner,
        '!legacy:' + owner,
      ])
    await c.query(
      `INSERT INTO public."user"(id,email,name,"emailVerified","createdAt","updatedAt")
       VALUES ($1,$1,'Removed',false,now(),now())`,
      [marker],
    )
    await c.query(
      `UPDATE public.wish_media SET owner_id=$2,state='failed',
       touched_at=clock_timestamp(),upload_session='' WHERE owner_id=$1`,
      [owner, marker],
    )
    await c.query('DELETE FROM public."user" WHERE id=$1', args)
    return 'withdrawn'
  })
}
