import { createHmac } from 'node:crypto'
import type { Pool } from 'pg'

// Charge the source first so one exhausted address cannot drain the shared
// allowance. One statement, database clock and row locks across all instances.
export async function admit(pool: Pool, address: string, op: string | null) {
  const source = createHmac('sha256', process.env.BETTER_AUTH_SECRET!)
    .update('winter-wishes/budget/v1/' + address)
    .digest('hex')
  const cost = ['part', 'media', 'sharedMedia'].includes(op ?? '') ? 4 : 1
  const result = await pool.query(
    `WITH cleanup AS (
      DELETE FROM wish_budget WHERE (minute,bucket) IN (
        SELECT minute,bucket FROM wish_budget WHERE minute < now()-interval '2 minutes'
        ORDER BY minute,bucket LIMIT 32 FOR UPDATE SKIP LOCKED
      )
    ), source AS (
      INSERT INTO wish_budget SELECT date_trunc('minute', now()),$1,$2
      WHERE NOT EXISTS (SELECT FROM wish_budget WHERE minute=date_trunc('minute',now())
        AND bucket='global' AND used+$2>6000)
      ON CONFLICT(minute,bucket) DO UPDATE SET used=wish_budget.used+excluded.used
      WHERE wish_budget.used+excluded.used<=1200 RETURNING minute
    )
    INSERT INTO wish_budget SELECT minute,'global',$2 FROM source
    ON CONFLICT(minute,bucket) DO UPDATE SET used=wish_budget.used+excluded.used
    WHERE wish_budget.used+excluded.used<=6000`,
    [source, cost],
  )
  return result.rowCount === 1
}
