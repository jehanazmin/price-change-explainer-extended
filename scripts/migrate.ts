// Apply database migrations (also done automatically when the server starts).
import { openDb } from '../server/lib/db.ts'
import { dbPath } from './_env.ts'
const db = openDb(dbPath())
console.log(JSON.stringify({ migrations: (db.prepare('SELECT version FROM schema_migrations ORDER BY version').all() as any[]).map(r => r.version) }))
db.close()
