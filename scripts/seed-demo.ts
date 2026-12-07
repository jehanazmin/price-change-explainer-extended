// DEMO ONLY (sample data): creates demonstration accounts with a stated demo password, so a reviewer can try
// the system. Refuses to run unless DEMO_MODE=true. A normal installation never has default accounts (PR-6).
//   DEMO_MODE=true npm run seed-demo
import { openDb } from '../server/lib/db.ts'
import { createUser } from '../server/lib/auth.ts'
import { dbPath } from './_env.ts'

if (process.env.DEMO_MODE !== 'true') { console.error('Refused: set DEMO_MODE=true (demo/sample data only, never production).'); process.exit(2) }
const PW = 'Demo-pass-2026'
const db = openDb(dbPath())
const accounts = [
  ['Aina Admin (demo)', 'admin@demo.test', 'admin', null], ['Ivan Item (demo)', 'items@demo.test', 'item_manager', null],
  ['Priya Procurement (demo)', 'proc@demo.test', 'procurement', null], ['Kilat Sales (demo)', 'kilat@demo.test', 'supplier', '100007'],
  ['Harmoni Sales (demo)', 'harmoni@demo.test', 'supplier', '100006'],
] as const
for (const [name, email, role, supplierId] of accounts) {
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) continue
  await createUser(db, null, { name, email, role, supplierId, password: PW })
  console.log(`${role.padEnd(13)} ${email}`)
}
db.close()
console.log(`Demo password for all demo accounts: ${PW}`)
