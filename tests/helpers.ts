import { join } from 'node:path'
import { openDb, type DB } from '../server/lib/db.ts'
import { runImport } from '../server/lib/importer.ts'
import { createUser, type User } from '../server/lib/auth.ts'

export const SAMPLE = join(__dirname, '..', 'sample_data')

/** Fresh in-memory database loaded with the sample legacy data. */
export function freshDb(): DB {
  const db = openDb(':memory:')
  const r = runImport(db, join(SAMPLE, 'exports'), join(SAMPLE, 'company_files'))
  if (r.status !== 'ok') throw new Error(r.error)
  return db
}

export async function users(db: DB) {
  const admin = await createUser(db, null, { email: 'admin@t.test', name: 'Admin', role: 'admin', password: 'Admin-pass-2026', supplierId: null })
  const mk = (email: string, role: any, supplierId: string | null = null) => createUser(db, admin, { email, name: email.split('@')[0]!, role, password: 'Temp-pass-2026x', supplierId })
  return {
    admin, kilat: await mk('kilat@t.test', 'supplier', '100007'), harmoni: await mk('harmoni@t.test', 'supplier', '100006'),
    manager: await mk('manager@t.test', 'item_manager'), proc: await mk('proc@t.test', 'procurement'),
  } as Record<string, User>
}

export const future = (days = 10) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10)
