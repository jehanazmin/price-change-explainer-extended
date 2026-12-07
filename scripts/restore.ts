// PR-5 restore: STOP THE APP FIRST (docker compose stop app), then
//   npm run restore -- backups/app-YYYYMMDD-HHMMSS.sqlite
// The current database is kept as <db>.before-restore-<time> in case you need it.
import { copyFileSync, existsSync, renameSync, rmSync } from 'node:fs'
import Database from 'better-sqlite3'
import { dbPath } from './_env.ts'

const src = process.argv[2]
if (!src || !existsSync(src)) { console.error('Usage: npm run restore -- <backup file>'); process.exit(2) }
const probe = new Database(src, { readonly: true })
const integrity = probe.pragma('integrity_check', { simple: true })
probe.close()
if (integrity !== 'ok') { console.error('Backup file is damaged:', integrity); process.exit(1) }
const target = dbPath()
if (existsSync(target)) renameSync(target, `${target}.before-restore-${Date.now()}`)
for (const ext of ['-wal', '-shm']) rmSync(target + ext, { force: true })
copyFileSync(src, target)
const db = new Database(target)
const counts = Object.fromEntries(['users', 'submissions', 'audit_log'].map(t => [t, (db.prepare(`SELECT count(*) n FROM ${t}`).get() as any).n]))
db.close()
console.log(JSON.stringify({ restored: src, to: target, counts }))
