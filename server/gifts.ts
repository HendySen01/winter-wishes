import type { Pool } from 'pg'
import { commands } from './contracts'

const summary = 'id,name,revision,updated_at AS "updatedAt"'
const fields = summary + ',draft'
const owned = 'owner_id=$1 AND id=$2'
export async function gifts(pool: Pool, owner: string, input: unknown) {
  const parsed = commands.safeParse(input)
  if (!parsed.success)
    return Response.json({ error: 'invalid' }, { status: 400 })
  const cmd = parsed.data
  if (cmd.action === 'list') {
    const result = await pool.query(
      'SELECT ' +
        summary +
        ' FROM wish_gift WHERE owner_id=$1 ORDER BY updated_at DESC,id',
      [owner],
    )
    return Response.json(result.rows)
  }
  const key = [owner, cmd.id]
  const missing = () => Response.json({ error: 'missing' }, { status: 404 })
  const conflict = () => Response.json({ error: 'conflict' }, { status: 409 })
  if (cmd.action === 'open') {
    const result = await pool.query(
      'SELECT ' + fields + ' FROM wish_gift WHERE ' + owned,
      key,
    )
    return result.rowCount ? Response.json(result.rows[0]) : missing()
  }
  if (cmd.action === 'create') {
    // Replaying an identical creation after a lost response never overwrites edits.
    const result = await pool.query(
      `INSERT INTO wish_gift(owner_id,id,name,draft) VALUES($1,$2,$3,$4)
      ON CONFLICT (owner_id,id) DO UPDATE SET name=wish_gift.name
      WHERE wish_gift.revision=1 AND wish_gift.name=excluded.name AND wish_gift.draft=excluded.draft
      RETURNING ${fields}`,
      [...key, cmd.name, cmd.draft],
    )
    return result.rowCount ? Response.json(result.rows[0]) : conflict()
  }
  const where = owned + ' AND revision=$3'
  const values = [...key, cmd.revision]
  const result =
    cmd.action === 'delete'
      ? await pool.query('DELETE FROM wish_gift WHERE ' + where, values)
      : await pool.query(
          `UPDATE wish_gift SET ${cmd.action === 'save' ? 'draft' : 'name'}=$4,
      revision=revision+1,updated_at=clock_timestamp() WHERE ${where} RETURNING ${fields}`,
          [...values, cmd.action === 'save' ? cmd.draft : cmd.name],
        )
  if (result.rowCount) return Response.json(result.rows[0] ?? { deleted: true })
  const exists = await pool.query('SELECT 1 FROM wish_gift WHERE ' + owned, key)
  return exists.rowCount ? conflict() : missing()
}
