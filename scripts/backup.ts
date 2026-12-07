// PR-5 backup: online, consistent copy of the database (SQLite backup API; the app can keep running).
//   npm run backup                -> backups/app-YYYYMMDD-HHMMSS.sqlite
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { dbPath } from './_env.ts'

const dir = process.env.BACKUP_DIR || './backups'
const keep = Number(process.env.BACKUP_KEEP || 30)
mkdirSync(dir, { recursive: true })
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
const target = join(dir, `app-${stamp}.sqlite`)
const db = new Database(dbPath(), { readonly: true, fileMustExist: true })
await db.backup(target)
db.close()
const check = new Database(target, { readonly: true })
const integrity = (check.pragma('integrity_check', { simple: true }))
const counts = Object.fromEntries(['users', 'submissions', 'audit_log'].map(t => [t, (check.prepare(`SELECT count(*) n FROM ${t}`).get() as any).n]))
check.close()
const old = readdirSync(dir).filter(f => /^app-.*\.sqlite$/.test(f)).sort().reverse().slice(keep)
old.forEach(f => rmSync(join(dir, f)))
console.log(JSON.stringify({ backup: target, integrity, counts, removedOld: old.length }))
if (integrity !== 'ok') process.exit(1)
