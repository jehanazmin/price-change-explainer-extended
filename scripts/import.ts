// PR-9: import items, suppliers, BOM and cost data from the legacy export files (read only). Safe to rerun.
//   npm run import            (uses NUXT_LEGACY_EXPORT_DIR and NUXT_LEGACY_COMPANY_DIR)
//   npm run import -- <exportDir> <companyDir>
import { openDb } from '../server/lib/db.ts'
import { runImport } from '../server/lib/importer.ts'
import { dbPath, need } from './_env.ts'

const [exp, comp] = [process.argv[2] || need('NUXT_LEGACY_EXPORT_DIR'), process.argv[3] || need('NUXT_LEGACY_COMPANY_DIR')]
const db = openDb(dbPath())
const r = runImport(db, exp, comp, { email: 'import-job' })
db.close()
console.log(JSON.stringify({ status: r.status, run: r.runId, counts: r.counts, issues: r.issues, cleanedAutomatically: r.cleaned, recost: r.recost ? `${r.recost.matched}/${r.recost.lines} lines, ${r.recost.productsMatched}/${r.recost.products} products reproduce SAP` : undefined, error: r.error }, null, 2))
process.exit(r.status === 'ok' ? 0 : 1)
