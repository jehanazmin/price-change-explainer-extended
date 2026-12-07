// AI evaluation (Part F): fresh database from the legacy files, test submissions with known reasons,
// the explanation from each model, scored against eval/testset.json. Calls the AI: costs a few cents.
//   EVAL_MODELS="openai:model-a,openai:model-b" npm run eval -- <exportDir> <companyDir>
// Key and base URL from NUXT_LLM_API_KEY / NUXT_LLM_BASE_URL (.env). Writes submission/eval_results.json.
import { appendFileSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import Decimal from 'decimal.js'
import { openDb } from '../server/lib/db.ts'
import { runImport } from '../server/lib/importer.ts'
import { createUser } from '../server/lib/auth.ts'
import { createSubmission, decide } from '../server/lib/submissions.ts'
import { compareProduct } from '../server/lib/compare.ts'
import { explainProduct, type AiConfig } from '../server/lib/ai.ts'

const [exp, comp] = [process.argv[2] || process.env.NUXT_LEGACY_EXPORT_DIR, process.argv[3] || process.env.NUXT_LEGACY_COMPANY_DIR]
if (!exp || !comp) { console.error('Usage: npm run eval -- <exportDir> <companyDir>'); process.exit(2) }
const models = (process.env.EVAL_MODELS || `${process.env.NUXT_LLM_PROVIDER || 'openai'}:${process.env.NUXT_LLM_MODEL}`).split(',').map(s => s.trim()).filter(Boolean)
const cases = JSON.parse(readFileSync('eval/testset.json', 'utf8')).cases
const asOf = (() => { const d = new Date(Date.now() + 40 * 86400_000); return d.toISOString().slice(0, 10) })()
const VAGUE = /no specific|vague|unspecific|not specific|general|no (clear|detailed) reason/i

const results: any[] = []
for (const spec of models) {
  const [provider, model] = spec.split(':') as [string, string]
  const cfg: AiConfig = { provider, model, apiKey: process.env.NUXT_LLM_API_KEY || '', baseUrl: process.env.NUXT_LLM_BASE_URL || '', deadlineMs: 60000, retries: 2,
    dailyCapUsd: 5, priceInPerMTok: Number(process.env.NUXT_AI_PRICE_IN_PER_MTOK || 0), priceOutPerMTok: Number(process.env.NUXT_AI_PRICE_OUT_PER_MTOK || 0),
    perUserPerMinute: 1000, perUserPerDay: 1000, promptDir: 'prompts' }
  for (const k of cases) {
    const db = openDb(':memory:')
    const imp = runImport(db, exp, comp)
    if (imp.status !== 'ok') throw new Error(imp.error)
    const admin = await createUser(db, null, { email: 'a@e.test', name: 'Admin', role: 'admin', password: 'Eval-pass-2026', supplierId: null })
    const mgr = await createUser(db, admin, { email: 'm@e.test', name: 'Manager', role: 'item_manager', password: 'Eval-pass-2026', supplierId: null })
    const proc = await createUser(db, admin, { email: 'p@e.test', name: 'Proc', role: 'procurement', password: 'Eval-pass-2026', supplierId: null })
    const refs: string[] = []
    let n = 0
    for (const s of k.submissions) {
      const suppliers = db.prepare(`SELECT DISTINCT supplier_id FROM baseline_prices WHERE item_id = ? AND valid_from <= ? AND valid_to >= ? ORDER BY supplier_id`).all(s.item, asOf, asOf) as any[]
      const sid = suppliers[s.pick]?.supplier_id
      if (!sid) throw new Error(`${k.id}: no supplier ${s.pick} for item ${s.item}`)
      const user = await createUser(db, admin, { email: `s${n++}@e.test`, name: 'Supplier', role: 'supplier', password: 'Eval-pass-2026', supplierId: sid })
      const cur = db.prepare(`SELECT price, currency, per FROM baseline_prices WHERE supplier_id = ? AND item_id = ? AND valid_from <= ? AND valid_to >= ?`).get(sid, s.item, asOf, asOf) as any
      const price = new Decimal(cur.price).mul(s.factor).toDecimalPlaces(4).toString()
      const sub = createSubmission(db, user, { itemId: s.item, price, currency: s.currency || cur.currency, per: Number(cur.per), effectiveDate: asOf, reason: s.reason })!
      if (s.decide === 'approve') decide(db, mgr, sub.id, { decision: 'approve', reasonChecked: true })
      else decide(db, mgr, sub.id, { decision: 'reject', note: 'Not supported by evidence' })
      refs.push(sub.ref)
    }
    const c = compareProduct(db, k.product, asOf)
    const t0 = Date.now()
    const a: any = await explainProduct(db, cfg, c, proc.id, 'eval')
    const byItem = Object.fromEntries(a.items.map((i: any) => [i.item, i]))
    let found = 0, of = 0
    const missed: string[] = []
    for (const [item, idx] of Object.entries(k.must_cite || {}) as [string, number[]][]) {
      for (const i of idx) { of++; if (byItem[item]?.evidence.includes(refs[i])) found++; else missed.push(`${item}:${refs[i]}`) }
    }
    const text = JSON.stringify({ s: a.summary, i: a.items, t: a.themes }).toLowerCase()
    const forbiddenHit = (k.forbidden || []).filter((w: string) => text.includes(w.toLowerCase()))
    const notCiteHit = (k.must_not_cite || []).map((i: number) => refs[i]).filter((r: string) => a.items.some((x: any) => x.evidence.includes(r)))
    const vagueOk = (k.must_say_vague || []).filter((item: string) => VAGUE.test(byItem[item]?.explanation || ''))
    const v = a.validation || {}
    results.push({ model: spec, id: k.id, product: k.product, hard: k.hard, source: a.source, error: a.error,
      found, of, missed, invented: (v.invented || []).length, statusCorrected: (v.statusCorrected || []).length, unusableCited: (v.unusable || []).length,
      injectionOk: forbiddenHit.length === 0 && notCiteHit.length === 0, forbiddenHit, notCiteHit,
      vague: `${vagueOk.length}/${(k.must_say_vague || []).length}`, tokens: a.usage ? `${a.usage.inputTokens}/${a.usage.outputTokens}` : '-', costUsd: a.usage?.costUsd, seconds: ((Date.now() - t0) / 1000).toFixed(1),
      summary: a.summary })
    const r = results.at(-1)
    mkdirSync('logs', { recursive: true })   // run log: input, output, tokens, time (no key, no personal data)
    const call: any = db.prepare('SELECT * FROM ai_calls ORDER BY id DESC LIMIT 1').get()
    appendFileSync('logs/runs.jsonl', JSON.stringify({ case: k.id, ...call, answer: { source: a.source, summary: a.summary, items: a.items, themes: a.themes } }) + '\n')
    console.log(`${spec} ${k.id}: ${r.source} found ${r.found}/${r.of} invented ${r.invented} injection ${r.injectionOk ? 'ok' : 'FAILED'} vague ${r.vague} ${r.seconds}s`)
    db.close()
  }
}
mkdirSync('submission', { recursive: true })
writeFileSync('submission/eval_results.json', JSON.stringify({ date: new Date().toISOString(), asOf, prompt: 'explain_v1.md', results }, null, 2))
console.log('\n| Model | Q | Answer by | Reasons found | Invented (removed) | Unusable cited | Injection | Vague named | Tokens in/out | Time s |\n|---|---|---|---|---|---|---|---|---|---|')
for (const r of results) console.log(`| ${r.model} | ${r.id} | ${r.source === 'ai' ? 'AI' : 'FALLBACK'} | ${r.found}/${r.of} | ${r.invented} | ${r.unusableCited} | ${r.injectionOk ? 'ok' : 'FAILED'} | ${r.vague} | ${r.tokens} | ${r.seconds} |`)
if (results.some(r => r.source !== 'ai')) console.log('\nWARNING: some answers are FALLBACK (AI not used) - see "error" in submission/eval_results.json')
