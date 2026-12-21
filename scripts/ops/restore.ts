import assert from 'node:assert/strict'
import type { PoolClient } from 'pg'
import { tables, verify, digest, type Archive } from './archive'
import { transaction } from '../../server/transaction'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

// Run against a newly migrated, isolated database. Never expose the target to
// the app until deletion receipts are reconciled and the restore is reviewed.
export async function restore(
  db: PoolClient,
  archive: Archive,
  directory: string,
) {
  verify(archive)
  const {
    rows: [target],
  } = await db.query(
    "SELECT current_database() AS name,host(inet_server_addr()) AS host,current_setting('server_version_num')::int AS version",
  )
  assert(
    /^ww_restore_[a-z0-9_]+$/.test(target.name) &&
      target.host === '127.0.0.1' &&
      Math.trunc(target.version / 10000) === 18,
  )
  await mkdir(directory, { mode: 0o700 })
  return transaction(db, async (c) => {
    await c.query('SET LOCAL search_path=public,pg_catalog')
    for (const name of tables) {
      if (name === 'wish_migrations') {
        const expected = (
          JSON.parse(archive.rows[name]) as { name: string; checksum: string }[]
        )
          .map((x) => [x.name, x.checksum])
          .sort()
        const ledger = await c.query(
          'SELECT name,checksum FROM public.wish_migrations ORDER BY name',
        )
        assert.equal(expected.length, 7)
        assert.deepEqual(
          ledger.rows.map((r) => [r.name, r.checksum]),
          expected,
        )
        continue
      }
      const table = `public."${name}"`
      await c.query('LOCK TABLE ' + table + ' IN ACCESS EXCLUSIVE MODE')
      assert.equal(
        (await c.query('SELECT 1 FROM ' + table + ' LIMIT 1')).rowCount,
        0,
      )
      const select =
        'SELECT * FROM json_populate_recordset(NULL::' + table + ',$1::json)'
      const args = [archive.rows[name]]
      await c.query(
        'INSERT INTO ' + table + ' OVERRIDING SYSTEM VALUE ' + select,
        args,
      )
      const check = await c.query(
        `WITH imported AS (${select})
  SELECT 1 FROM ((SELECT to_jsonb(t) FROM ${table} t EXCEPT ALL SELECT to_jsonb(i) FROM imported i)
  UNION ALL (SELECT to_jsonb(i) FROM imported i EXCEPT ALL SELECT to_jsonb(t) FROM ${table} t)) delta LIMIT 1`,
        args,
      )
      assert.equal(check.rowCount, 0)
    }
    const { last_value, is_called } = archive.sequence
    const next = BigInt(last_value) + (is_called ? 1n : 0n)
    assert(
      next >
        BigInt(
          (
            await c.query(
              'SELECT coalesce(max(seq),0)::text AS n FROM wish_interaction',
            )
          ).rows[0].n,
        ),
    )
    await c.query(
      'ALTER TABLE wish_interaction ALTER COLUMN seq RESTART WITH ' + next,
    )
    for (const item of archive.objects) {
      const path = join(directory, item.key)
      await writeFile(path, Buffer.from(item.data, 'base64'), {
        flag: 'wx',
        mode: 0o600,
      })
      assert.equal(digest(await readFile(path)), item.hash)
    }
    // Old grants, sessions and pending credentials cannot become valid again.
    await c.query('DELETE FROM public."session"')
    await c.query('DELETE FROM public.verification')
    await c.query(
      'UPDATE public.wish_publication SET revoked_at=coalesce(revoked_at,clock_timestamp())',
    )
    await c.query('DELETE FROM public.wish_publication_media')
    return {
      tables: tables.length,
      objects: archive.objects.length,
      quarantined: true,
    }
  })
}
