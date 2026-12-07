// SQLite database (one file on a volume). WAL mode: readers do not block the writer.
// Migrations are numbered .sql files applied once, in order, inside a transaction.
import Database from 'better-sqlite3'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type DB = Database.Database

const here = dirname(fileURLToPath(import.meta.url))

export function migrationsDir(): string {
  // MIGRATIONS_DIR, else next to this file (scripts, tests), else ./server/lib/migrations (production bundle)
  const candidates = [process.env.MIGRATIONS_DIR, join(here, 'migrations'), join(process.cwd(), 'server', 'lib', 'migrations')]
  const found = candidates.find(c => c && existsSync(join(c, '001_init.sql')))
  if (!found) throw new Error('database migrations folder not found (set MIGRATIONS_DIR)')
  return found
}

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  db.pragma('synchronous = NORMAL')
  migrate(db)
  return db
}

export function migrate(db: DB, dir = migrationsDir()): string[] {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)')
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r: any) => r.version))
  const applied: string[] = []
  for (const file of readdirSync(dir).filter(f => /^\d+_.*\.sql$/.test(f)).sort()) {
    if (done.has(file)) continue
    const sql = readFileSync(join(dir, file), 'utf8')
    db.transaction(() => {
      db.exec(sql)
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(file, new Date().toISOString())
    })()
    applied.push(file)
  }
  return applied
}

export function healthCheck(db: DB): { ok: boolean, migrations: number, error?: string } {
  try {
    db.prepare('SELECT 1').get()
    const n = (db.prepare('SELECT count(*) n FROM schema_migrations').get() as any).n
    return { ok: true, migrations: n }
  }
  catch (e: any) {
    return { ok: false, migrations: 0, error: String(e?.message || e) }
  }
}
