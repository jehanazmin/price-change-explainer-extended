// PR-15 capacity: 20 users at once for 30 s against the main pages' API calls; reports the 95th percentile.
//   BASE_URL=http://127.0.0.1:3000 LT_SUPPLIER=... LT_SUPPLIER_PW=... LT_PROC=... LT_PROC_PW=... npm run loadtest
import autocannon from 'autocannon'

const base = process.env.BASE_URL || 'http://127.0.0.1:3000'
async function cookie(email: string, password: string): Promise<string> {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
  if (!r.ok) throw new Error(`login failed for ${email}: ${r.status}`)
  return r.headers.get('set-cookie')!.split(';')[0]!
}
const sup = await cookie(process.env.LT_SUPPLIER!, process.env.LT_SUPPLIER_PW!)
const proc = await cookie(process.env.LT_PROC!, process.env.LT_PROC_PW!)
const product = process.env.LT_PRODUCT || '200001'
const requests = [
  { method: 'GET', path: '/', headers: {} },                                              // page shell
  { method: 'GET', path: '/api/supplier/items', headers: { cookie: sup } },               // supplier form
  { method: 'GET', path: '/api/submissions', headers: { cookie: sup } },                  // supplier history
  { method: 'GET', path: '/api/products', headers: { cookie: proc } },
  { method: 'GET', path: `/api/products/${product}/compare`, headers: { cookie: proc } }, // procurement re-costing (heaviest page)
  { method: 'GET', path: '/api/submissions?status=pending', headers: { cookie: proc } },
]
const result = await autocannon({ url: base, connections: 20, duration: Number(process.env.LT_SECONDS || 30), requests: requests as any })
const p95 = (result.latency as any).p95 ?? (result.latency as any).p97_5
const out = { date: new Date().toISOString(), connections: 20, seconds: result.duration, requests: result.requests.total, rps: result.requests.average,
  latencyMs: { p50: result.latency.p50, p90: result.latency.p90, p95, p99: result.latency.p99, max: result.latency.max },
  errors: result.errors, non2xx: result.non2xx, timeouts: result.timeouts, target: 'p95 < 1000 ms', pass: p95 < 1000 && result.non2xx === 0 }
console.log(JSON.stringify(out, null, 2))
process.exit(out.pass ? 0 : 1)
