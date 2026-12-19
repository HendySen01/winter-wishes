import { ownedTransaction } from './transaction.js'
import type { Pool, PoolClient } from 'pg'
import { commands, validDraft } from './contracts.js'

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
    if (!result.rowCount) return missing()
    if (!validDraft(result.rows[0].draft))
      return Response.json({ error: 'unsupported' }, { status: 410 })
    return Response.json(result.rows[0])
  }
  return ownedTransaction(pool, owner, async (db) => {
    const refs = new Map<string, string>()
    if ('draft' in cmd) {
      for (const { asset } of cmd.draft.memories.items)
        if (asset.kind === 'stored') refs.set(asset.key, 'photo')
      const { track } = cmd.draft.music
      if (track.kind === 'stored') {
        if (refs.has(track.key)) return missing()
        refs.set(track.key, 'audio')
      }
      if (refs.size) {
        const found = await db.query(
          "SELECT id,kind FROM wish_media WHERE owner_id=$1 AND id=ANY($2::uuid[]) AND state='ready'",
          [owner, [...refs.keys()]],
        )
        if (
          found.rowCount !== refs.size ||
          found.rows.some((row) => refs.get(row.id) !== row.kind)
        )
          return Response.json({ error: 'mediaMissing' }, { status: 404 })
      }
    }
    if (cmd.action === 'delete' || cmd.action === 'save') {
      await db.query(
        'UPDATE wish_media SET touched_at=now() WHERE owner_id=$1 AND id IN (SELECT media_id FROM wish_gift_media WHERE owner_id=$1 AND gift_id=$2)',
        key,
      )
    }
    const response = await write(db)
    if (response.ok && 'draft' in cmd) {
      await db.query(
        'DELETE FROM wish_gift_media WHERE owner_id=$1 AND gift_id=$2',
        key,
      )
      if (refs.size)
        await db.query(
          'INSERT INTO wish_gift_media(owner_id,gift_id,media_id) SELECT $1,$2,unnest($3::uuid[])',
          [...key, [...refs.keys()]],
        )
    }
    return response
  })
  async function write(pool: PoolClient) {
    if (cmd.action === 'list' || cmd.action === 'open') throw Error()
    if (cmd.action === 'create') {
      const full = await pool.query(
        `SELECT 1 WHERE NOT EXISTS (SELECT FROM wish_gift WHERE owner_id=$1 AND id=$2) AND EXISTS (SELECT FROM wish_gift WHERE owner_id=$1 OFFSET 99)`,
        key,
      )
      if (full.rowCount)
        return Response.json({ error: 'draftFull' }, { status: 429 })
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
    if (result.rowCount)
      return Response.json(result.rows[0] ?? { deleted: true })
    const exists = await pool.query(
      'SELECT 1 FROM wish_gift WHERE ' + owned,
      key,
    )
    return exists.rowCount ? conflict() : missing()
  }
}
