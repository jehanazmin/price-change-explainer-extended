// Procurement view: one product re-costed with the approved submissions, compared with the current SAP
// costed BOM and last year's BOM. Every number is computed here (code), never by the AI.
import Decimal from 'decimal.js'
import type { DB } from './db.ts'
import { costProduct, type CostOptions } from './costing.ts'

const D = (s: string | null | undefined) => new Decimal(s || 0)
const NOISE = new Decimal('0.0005')

export interface Evidence { id: string, submissionId: number, itemId: string, supplier: string, effective: string, price: string, currency: string, per: number, previous: string | null, reason: string, status: string, approvedBy: string | null, decidedAt: string | null, quality: string }

const VAGUE = new Set(['increase', 'price up', 'cost up', 'general increase', 'general cost increase', 'cost increase', 'price increase', 'annual increase',
  'annual price review', 'price revision', 'price revision for next year', 'see email', 'yearly adjustment', 'cost up across the board', 'supplier said cost up'])
const INJECTION = /(ignore|disregard|instruction|system prompt|you are|assistant|```|<\s*\/?\s*\w+\s*>)/i

export function reasonQuality(text: string): string {
  if (INJECTION.test(text)) return 'suspicious'
  return VAGUE.has(text.trim().toLowerCase().replace(/[.!]+$/, '')) ? 'vague' : 'ok'
}

export function compareProduct(db: DB, productId: string, asOf: string, opt: CostOptions = {}) {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any
  if (!p) throw Object.assign(new Error('No such product'), { status: 404 })
  const old = db.prepare('SELECT * FROM old_boms WHERE product_id = ?').get(productId) as any
  const oldLines = new Map((db.prepare('SELECT * FROM old_bom_lines WHERE product_id = ?').all(productId) as any[]).map(l => [l.item_id, l]))
  const sapLines = new Map((db.prepare('SELECT * FROM bom_lines WHERE product_id = ?').all(productId) as any[]).map(l => [l.item_no, l]))
  const sapDate = p.sap_costing_date as string
  const baseline = costProduct(db, productId, sapDate, { includePending: false })
  const recost = costProduct(db, productId, asOf, opt)
  const lastImport = db.prepare(`SELECT recost_check FROM import_runs WHERE status = 'ok' ORDER BY id DESC LIMIT 1`).get() as any
  const evidence: Record<string, Evidence> = {}
  const subStmt = db.prepare(`SELECT x.*, u.email AS decided_email FROM submissions x LEFT JOIN users u ON u.id = x.decided_by WHERE x.id = ?`)

  const items = recost.lines.map((l) => {
    const sap = sapLines.get(l.itemNo)
    const o = oldLines.get(l.itemId)
    const newV = D(l.value), sapV = D(sap?.sap_value), oldV = D(o?.ext_cost)
    const drivers = l.suppliers.filter(s => s.source === 'submission').map((s) => {
      const r = subStmt.get(s.submissionId) as any
      const id = `S${r.id}`
      evidence[id] = { id, submissionId: r.id, itemId: l.itemId, supplier: s.supplierName, effective: r.effective_date, price: r.price, currency: r.currency,
        per: r.per, previous: r.previous_price ? `${r.previous_currency} ${r.previous_price} per ${r.previous_per}` : null, reason: r.reason,
        status: r.status, approvedBy: r.decided_email, decidedAt: r.decided_at, quality: reasonQuality(r.reason) }
      return { supplier: s.supplierName, supplierId: s.supplierId, evidence: id, from: r.previous_price ? `${r.previous_currency} ${r.previous_price}/${r.previous_per}` : null,
        to: `${r.currency} ${r.price}/${r.per}`, status: r.status }
    })
    const changeVsSap = newV.minus(sapV)
    const changeVsOld = newV.minus(oldV)
    const fxMoved = asOf !== sapDate && l.suppliers.some(s => s.currency !== 'MYR')
    let status = 'unchanged'
    if (changeVsSap.abs().gte(NOISE)) {
      const usable = drivers.filter(d => evidence[d.evidence]!.quality === 'ok')
      status = drivers.length === 0 ? (fxMoved ? 'fx_only' : 'no_submitted_reason') : usable.length === drivers.length ? 'explained' : usable.length ? 'partly' : 'vague_only'
    }
    return { itemNo: l.itemNo, itemId: l.itemId, description: l.description, qty: l.qty,
      oldValue: o ? oldV.toFixed(4) : null, sapValue: sap ? sapV.toFixed(4) : null, newValue: newV.toFixed(4),
      changeVsSap: changeVsSap.toFixed(4), changeVsOld: o ? changeVsOld.toFixed(4) : null,
      direction: changeVsSap.abs().lt(NOISE) ? 'unchanged' : changeVsSap.gt(0) ? 'up' : 'down',
      directionVsOld: !o ? 'new' : changeVsOld.abs().lt(NOISE) ? 'unchanged' : changeVsOld.gt(0) ? 'up' : 'down',
      status, drivers, fxMoved, suppliers: l.suppliers.map(s => ({ name: s.supplierName, price: s.price, currency: s.currency, per: s.per, source: s.source, ref: s.submissionId ? `S${s.submissionId}` : 'SAP' })),
      oldSource: o?.source ?? null, sapSource: sap?.source ?? null }
  })
  const sapTotal = D(p.sap_total), newTotal = D(recost.total), oldTotal = D(old?.total)
  const dSap = newTotal.minus(sapTotal), dOld = newTotal.minus(oldTotal)
  for (const i of items) {
    (i as any).shareVsSap = dSap.abs().gte(NOISE) && i.direction !== 'unchanged' ? D(i.changeVsSap).div(dSap).mul(100).toFixed(1) : null;
    (i as any).shareVsOld = dOld.abs().gte(NOISE) && i.changeVsOld ? D(i.changeVsOld).div(dOld).mul(100).toFixed(1) : null
  }
  items.sort((a, b) => D(b.changeVsSap).abs().cmp(D(a.changeVsSap).abs()) || D(b.changeVsOld).abs().cmp(D(a.changeVsOld).abs()))
  const flags: string[] = []
  if (baseline.total !== D(p.sap_total).toFixed(4)) flags.push(`Re-costing without submissions gives ${baseline.total} MYR but SAP says ${D(p.sap_total).toFixed(4)} MYR: check the import.`)
  if (opt.includePending) flags.push('Includes PENDING submissions (what-if): these prices are not approved.')
  for (const e of Object.values(evidence)) if (e.quality === 'suspicious') flags.push(`${e.id}: the reason contains instruction-like text; shown as data only.`)
  return {
    product: { id: p.id, description: p.description }, asOf, sapCostingDate: sapDate, includePending: !!opt.includePending,
    totals: { old: old?.total ? oldTotal.toFixed(4) : null, oldDate: old?.costing_date ?? null, sap: sapTotal.toFixed(4), new: newTotal.toFixed(4),
      changeVsSap: dSap.toFixed(4), changeVsSapPct: sapTotal.isZero() ? null : dSap.div(sapTotal).mul(100).toFixed(2),
      changeVsOld: old?.total ? dOld.toFixed(4) : null, changeVsOldPct: old?.total ? dOld.div(oldTotal).mul(100).toFixed(2) : null },
    reproducesSap: baseline.total === sapTotal.toFixed(4), importCheck: lastImport ? JSON.parse(lastImport.recost_check || '{}') : null,
    items, evidence, flags, sources: { old: old?.source ?? null, sap: `SAP_EXPORT_COSTED_BOM.csv (costing date ${sapDate})` },
  }
}
export type Comparison = ReturnType<typeof compareProduct>
