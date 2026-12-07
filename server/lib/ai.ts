// PR-12 AI controls. The AI is called from the server only; the key never reaches the browser.
//  * deadline (default 30 s total) with per-attempt timeout and retries with back-off
//  * fallback answer without AI whenever anything fails
//  * per-user rate limit and a daily cost cap (stored in ai_calls)
//  * versioned prompt file; only the fields needed are sent
//  * every reason the AI cites is checked to exist in the data for that item
//  * every call is logged (ai_calls table + structured console log)
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Decimal from 'decimal.js'
import type { DB } from './db.ts'
import type { Comparison } from './compare.ts'
import { log } from './log.ts'
import { todayMY } from './time.ts'

export interface AiConfig {
  provider: string, apiKey: string, model: string, baseUrl: string, deadlineMs: number, retries: number,
  dailyCapUsd: number, priceInPerMTok: number, priceOutPerMTok: number, perUserPerMinute: number, perUserPerDay: number, promptDir: string
}

export class LLMError extends Error {
  retry: boolean
  constructor(m: string, retry = true) { super(m); this.retry = retry }
}

export function loadPrompt(dir: string, name = 'explain_v1.md') {
  const text = readFileSync(join(dir, name), 'utf8')
  const version = text.match(/#\s*version:\s*(\S+)/)?.[1] || '0'
  return { version: `${name}@${version}`, system: text.split('## system')[1]!.split('## user')[0]!.trim(), user: text.split('## user')[1]!.trim() }
}

// ---------------------------------------------------------------- facts (data minimisation)
export function buildFacts(c: Comparison) {
  const changed = c.items.filter(i => i.direction !== 'unchanged')
  const used = new Set(changed.flatMap(i => i.drivers.map(d => d.evidence)))
  return {
    product: c.product.id, description: c.product.description, as_of: c.asOf,
    last_year_cost_myr: c.totals.old, current_sap_cost_myr: c.totals.sap, recosted_cost_myr: c.totals.new,
    change_vs_sap_myr: c.totals.changeVsSap, change_vs_sap_pct: c.totals.changeVsSapPct,
    change_vs_last_year_myr: c.totals.changeVsOld, change_vs_last_year_pct: c.totals.changeVsOldPct,
    changed_items: changed.map(i => ({ item: i.itemId, description: i.description, direction: i.direction, change_vs_sap_myr: i.changeVsSap,
      share_pct: (i as any).shareVsSap, status: i.status, submissions: i.drivers.map(d => ({ supplier: d.supplier, from: d.from, to: d.to, evidence: d.evidence })) })),
    evidence: Object.values(c.evidence).filter(e => used.has(e.id)).map(e => ({ id: e.id, item: e.itemId, supplier: e.supplier, effective: e.effective, reason: e.reason, quality: e.quality })),
    data_flags: c.flags,
  }
}

// ---------------------------------------------------------------- rule-based answer (no AI)
export function fallbackAnswer(c: Comparison, why: string) {
  const changed = c.items.filter(i => i.direction !== 'unchanged')
  const items = changed.map((i) => {
    const ev = i.drivers.map(d => d.evidence).filter(id => c.evidence[id]!.quality !== 'suspicious')
    const text = i.status === 'no_submitted_reason' ? 'No submitted reason recorded for this change.'
      : i.status === 'fx_only' ? 'Exchange-rate effect only.'
        : i.drivers.map(d => `${d.supplier}: ${d.from ?? '?'} → ${d.to} [${d.evidence}]`).join('; ')
    return { item: i.itemId, status: i.status, explanation: text, evidence: ev }
  })
  const up = changed.filter(i => i.direction === 'up').length
  const down = changed.length - up
  return { source: 'fallback' as const, error: why,
    summary: `Re-costed ${c.totals.new} MYR vs SAP ${c.totals.sap} MYR (${c.totals.changeVsSap} MYR). ${up} item(s) up, ${down} down because of submitted prices.`,
    themes: [] as any[], items, flags: [...c.flags], validation: { note: 'rule-based answer; no AI used' } }
}

// ---------------------------------------------------------------- validation
export function validateAnswer(raw: any, c: Comparison) {
  const changed = new Map(c.items.filter(i => i.direction !== 'unchanged').map(i => [i.itemId, i]))
  const allowed = new Map([...changed].map(([k, i]) => [k, new Set(i.drivers.map(d => d.evidence))]))
  const report = { citations: 0, invented: [] as string[], unusable: [] as string[], statusCorrected: [] as string[], missingFilled: [] as string[], unknownItems: [] as string[] }
  const fb = new Map(fallbackAnswer(c, '').items.map(i => [i.item, i]))
  const seen = new Set<string>()
  const items: any[] = []
  for (const it of Array.isArray(raw?.items) ? raw.items : []) {
    const id = String(it?.item ?? '')
    if (!changed.has(id) || seen.has(id)) { report.unknownItems.push(id); continue }
    seen.add(id)
    const ev: string[] = []
    for (const e of Array.isArray(it.evidence) ? it.evidence.map(String) : []) {
      report.citations++
      if (!allowed.get(id)!.has(e)) report.invented.push(`${id}:${e}`)
      else if (c.evidence[e]!.quality === 'suspicious') report.unusable.push(`${id}:${e}`)
      else ev.push(e)
    }
    const status = changed.get(id)!.status
    if (it.status !== status) report.statusCorrected.push(`${id}: ${it.status} -> ${status}`)
    items.push({ item: id, status, explanation: String(it.explanation ?? '').slice(0, 600), evidence: ev })
  }
  for (const id of changed.keys()) if (!seen.has(id)) { report.missingFilled.push(id); items.push({ ...fb.get(id), explanation: '(AI skipped this item) ' + fb.get(id)!.explanation }) }
  const themes = (Array.isArray(raw?.themes) ? raw.themes : []).slice(0, 10).map((t: any) => ({
    theme: String(t?.theme ?? '').slice(0, 80), direction: String(t?.direction ?? 'mixed').slice(0, 10),
    items: (t?.items || []).map(String).filter((x: string) => changed.has(x)),
    evidence: (t?.evidence || []).map(String).filter((e: string) => c.evidence[e] && c.evidence[e]!.quality !== 'suspicious'),
  })).filter((t: any) => t.items.length)
  return { source: 'ai' as const, summary: String(raw?.summary ?? '').slice(0, 1200), themes, items,
    flags: [...(Array.isArray(raw?.flags) ? raw.flags.map((f: any) => String(f).slice(0, 300)).slice(0, 20) : []), ...c.flags],
    validation: { ...report, inventedCount: report.invented.length } }
}

// ---------------------------------------------------------------- LLM call
async function callOnce(cfg: AiConfig, system: string, user: string, signal: AbortSignal) {
  const started = Date.now()
  if (cfg.provider === 'anthropic') {
    const r = await fetch(`${(cfg.baseUrl || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`, { method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: cfg.model, max_tokens: 8000, system, messages: [{ role: 'user', content: user }] }) })
    if (r.status === 401 || r.status === 403) throw new LLMError('AI key rejected', false)
    if (!r.ok) throw new LLMError(`AI service HTTP ${r.status}`, r.status === 429 || r.status >= 500)
    const j: any = await r.json()
    return { text: (j.content || []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join(''), inTok: j.usage?.input_tokens || 0, outTok: j.usage?.output_tokens || 0, ms: Date.now() - started }
  }
  // OpenAI-compatible; newer models want max_completion_tokens and no temperature, older ones max_tokens
  const variants = [{ max_completion_tokens: 8000 }, { max_tokens: 8000, temperature: 0 }]
  for (const extra of variants) {
    const r = await fetch(`${(cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`, { method: 'POST', signal,
      headers: { 'content-type': 'application/json', 'authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ model: cfg.model, ...extra, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) })
    if (r.status === 401 || r.status === 403) throw new LLMError('AI key rejected', false)
    if (r.status === 400) { const msg = (await r.text()).slice(0, 300); if (/max_(completion_)?tokens|temperature/.test(msg)) continue; throw new LLMError('AI service HTTP 400', false) }
    if (!r.ok) throw new LLMError(`AI service HTTP ${r.status}`, r.status === 429 || r.status >= 500)
    const j: any = await r.json()
    const text = j.choices?.[0]?.message?.content || ''
    if (!text.trim()) throw new LLMError('empty AI answer', true)
    return { text, inTok: j.usage?.prompt_tokens || 0, outTok: j.usage?.completion_tokens || 0, ms: Date.now() - started }
  }
  throw new LLMError('AI service rejected the request parameters', false)
}

export async function callLLM(cfg: AiConfig, system: string, user: string, fetchImpl = callOnce) {
  const deadline = Date.now() + cfg.deadlineMs
  let lastErr: any
  for (let attempt = 0; attempt <= cfg.retries; attempt++) {
    const left = deadline - Date.now()
    if (left < 1000) break
    const ctl = new AbortController()
    const t = setTimeout(() => ctl.abort(), left)
    try { return await fetchImpl(cfg, system, user, ctl.signal) }
    catch (e: any) {
      lastErr = e.name === 'AbortError' ? new LLMError('AI did not answer in time', false) : e
      if (lastErr instanceof LLMError && !lastErr.retry) break
      await new Promise(r => setTimeout(r, Math.min(500 * 2 ** attempt, 2000)))
    }
    finally { clearTimeout(t) }
  }
  throw lastErr || new LLMError('AI did not answer in time')
}

function extractJson(text: string) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('no JSON in AI answer')
  return JSON.parse(text.slice(a, b + 1))
}

export async function explainProduct(db: DB, cfg: AiConfig, c: Comparison, userId: number, requestId?: string, fetchImpl = callOnce) {
  const day = todayMY()
  const prompt = loadPrompt(cfg.promptDir)
  const record = (outcome: string, extra: Record<string, unknown> = {}) => {
    db.prepare(`INSERT INTO ai_calls (at, day, user_id, product_id, provider, model, prompt_version, input_tokens, output_tokens, cost_usd, ms, outcome, error, validation)
      VALUES (@at, @day, @user, @product, @provider, @model, @pv, @in, @out, @cost, @ms, @outcome, @error, @validation)`).run({
      at: new Date().toISOString(), day, user: userId, product: c.product.id, provider: cfg.provider, model: cfg.model, pv: prompt.version,
      in: extra.inTok ?? null, out: extra.outTok ?? null, cost: extra.cost ?? null, ms: extra.ms ?? null, outcome, error: extra.error ?? null,
      validation: extra.validation ? JSON.stringify(extra.validation) : null })
    log('info', 'ai.call', { requestId, product: c.product.id, model: cfg.model, outcome, ms: extra.ms, inTok: extra.inTok, outTok: extra.outTok, error: extra.error })
  }
  const changed = c.items.some(i => i.direction !== 'unchanged')
  if (!changed) return { ...fallbackAnswer(c, 'no item changed'), summary: 'No item changes cost with the approved submissions.', promptVersion: prompt.version }
  if (!cfg.apiKey || cfg.provider === 'none') { record('fallback', { error: 'AI not configured' }); return { ...fallbackAnswer(c, 'AI is not configured'), promptVersion: prompt.version } }

  // per-user limits counted from the ai_calls table, so they survive restarts
  const since = new Date(Date.now() - 60_000).toISOString()
  const lastMinute = (db.prepare(`SELECT count(*) n FROM ai_calls WHERE user_id = ? AND at > ? AND outcome IN ('ai', 'fallback')`).get(userId, since) as any).n
  const today = (db.prepare(`SELECT count(*) n FROM ai_calls WHERE user_id = ? AND day = ? AND outcome = 'ai'`).get(userId, day) as any).n
  if (lastMinute >= cfg.perUserPerMinute || today >= cfg.perUserPerDay) {
    record('rate_limited'); return { ...fallbackAnswer(c, 'your AI limit is reached; try again later'), promptVersion: prompt.version }
  }
  const spent = (db.prepare(`SELECT cost_usd FROM ai_calls WHERE day = ? AND cost_usd IS NOT NULL`).all(day) as any[]).reduce((a, r) => a.plus(r.cost_usd), new Decimal(0))
  if (spent.gte(cfg.dailyCapUsd)) { record('cap_reached', { error: `daily cap USD ${cfg.dailyCapUsd}` }); return { ...fallbackAnswer(c, 'the daily AI budget is used up'), promptVersion: prompt.version } }

  const facts = buildFacts(c)
  try {
    const res = await callLLM(cfg, prompt.system, prompt.user.replace('{facts}', JSON.stringify(facts)), fetchImpl)
    const cost = new Decimal(res.inTok).div(1e6).mul(cfg.priceInPerMTok).plus(new Decimal(res.outTok).div(1e6).mul(cfg.priceOutPerMTok)).toDecimalPlaces(6)
    const answer = validateAnswer(extractJson(res.text), c)
    record('ai', { inTok: res.inTok, outTok: res.outTok, cost: cost.toString(), ms: res.ms, validation: answer.validation })
    return { ...answer, model: cfg.model, promptVersion: prompt.version, usage: { inputTokens: res.inTok, outputTokens: res.outTok, ms: res.ms, costUsd: cost.toString() } }
  }
  catch (e: any) {
    const msg = String(e?.message || e).slice(0, 200)
    record('fallback', { error: msg })
    return { ...fallbackAnswer(c, msg), promptVersion: prompt.version }
  }
}
