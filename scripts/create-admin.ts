// Create an administrator from the command line (alternative to the /setup page). No default password:
// the password comes from NUXT_ADMIN_PASSWORD or is asked for. NUXT_ADMIN_EMAIL, NUXT_ADMIN_NAME.
import { createInterface } from 'node:readline/promises'
import { openDb } from '../server/lib/db.ts'
import { createUser } from '../server/lib/auth.ts'
import { dbPath } from './_env.ts'

const rl = createInterface({ input: process.stdin, output: process.stdout })
const email = process.env.NUXT_ADMIN_EMAIL || await rl.question('Admin email: ')
const name = process.env.NUXT_ADMIN_NAME || await rl.question('Admin name: ')
const password = process.env.NUXT_ADMIN_PASSWORD || await rl.question('Password (min 12 chars, letters and numbers): ')
rl.close()
const db = openDb(dbPath())
try {
  const u = await createUser(db, null, { email, name, role: 'admin', password, supplierId: null })
  console.log(`Administrator ${u.email} created.`)
}
catch (e: any) {
  console.error('Could not create the administrator:', e.issues ? e.issues.map((i: any) => i.message).join('; ') : e.message)
  process.exitCode = 1
}
finally { db.close() }
