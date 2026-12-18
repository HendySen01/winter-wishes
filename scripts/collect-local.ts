import { Pool } from 'pg'
import { collect } from '../server/collect'

// Explicit maintenance of an isolated local store only. Never run on startup.
const url = new URL(process.env.DATABASE_URL ?? '')
if (
  process.env.VERCEL ||
  !process.env.WISH_MEDIA_DIR ||
  url.hostname !== '127.0.0.1' ||
  process.argv[2] !== '--apply-local'
)
  throw Error(
    'Requires explicit local database, local file store and --apply-local',
  )
const pool = new Pool({ connectionString: url.href })
try {
  console.log('Removed unreferenced resources:', await collect(pool))
} finally {
  await pool.end()
}
