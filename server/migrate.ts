import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { getMigrations } from 'better-auth/db/migration'
import { database } from './database'

const { pool, auth } = database(true)
const dir = new URL('./migrations/', import.meta.url)
const client = await pool.connect()
try {
  await client.query('SELECT pg_advisory_lock(5700501)')
  const schema = await getMigrations(auth.options)
  console.log(
    'Auth tables to create',
    schema.toBeCreated.length,
    'tables to update',
    schema.toBeAdded.length,
  )
  await schema.runMigrations()
  await client.query('BEGIN')
  await client.query(
    'CREATE TABLE IF NOT EXISTS wish_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
  )
  for (const name of (await readdir(dir))
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    const sql = (await readFile(new URL(name, dir), 'utf8')).replaceAll(
      '\r\n',
      '\n',
    )
    const checksum = createHash('sha256').update(sql).digest('hex')
    const result = await client.query(
      'SELECT checksum FROM wish_migrations WHERE name=$1',
      [name],
    )
    if (result.rowCount) {
      if (result.rows[0].checksum !== checksum)
        throw new Error('Changed applied migration ' + name)
      console.log('Already applied', name)
      continue
    }
    await client.query(sql)
    await client.query(
      'INSERT INTO wish_migrations(name,checksum) VALUES ($1,$2)',
      [name, checksum],
    )
    console.log('Applied', name)
  }
  await client.query('COMMIT')
} finally {
  client.release(true)
  await pool.end()
}
