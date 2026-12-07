// SAP's costing rule (worked out in Scenario 1 and checked against all 214 lines of the costed BOM):
//   unit cost = simple average over all suppliers valid on the date of
//               round5( price / per x exchange rate on that date )
//   shown unit cost = average rounded to 5 decimals the way SAP does (binary floating point)
//   line value      = qty x unrounded average, rounded to 4 decimals (half up)
// Re-costing with submissions: an APPROVED submission whose effective date has arrived replaces that
// supplier's SAP price for the item. All arithmetic uses exact decimals (decimal.js), never floats.
import Decimal from 'decimal.js'
import type { DB } from './db.ts'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export const r4 = (d: Decimal) => d.toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
export const r5 = (d: Decimal) => d.toDecimalPlaces(5, Decimal.ROUND_HALF_UP)
export const display5 = (d: Decimal) => new Decimal(Number(d.toString()).toFixed(5))

export interface SupplierPrice {
  supplierId: string, supplierName: string, price: string, currency: string, per: string, fx: string,
  myrUnit: string, source: 'sap' | 'submission', submissionId?: number, effective?: string, reason?: string
}

export interface CostOptions { includePending?: boolean }

export function fxRate(db: DB, currency: string, on: string): Decimal {
  if (currency === 'MYR') return new Decimal(1)
  const r = db.prepare('SELECT rate FROM fx_rates WHERE currency = ? AND valid_from <= ? ORDER BY valid_from DESC LIMIT 1').get(currency, on) as any
  if (!r) throw new Error(`no exchange rate for ${currency} on ${on}`)
  return new Decimal(r.rate)
}

export function supplierPrices(db: DB, itemId: string, on: string, opt: CostOptions = {}): SupplierPrice[] {
  const base = db.prepare(`SELECT b.*, s.name AS supplier_name FROM baseline_prices b JOIN suppliers s ON s.id = b.supplier_id
    WHERE b.item_id = ? AND b.valid_from <= ? AND b.valid_to >= ? ORDER BY b.supplier_id`).all(itemId, on, on) as any[]
  const statuses = opt.includePending ? `('approved','pending')` : `('approved')`
  const subs = db.prepare(`SELECT x.*, s.name AS supplier_name FROM submissions x JOIN suppliers s ON s.id = x.supplier_id
    WHERE x.item_id = ? AND x.status IN ${statuses} AND x.effective_date <= ?
    ORDER BY x.effective_date DESC, x.id DESC`).all(itemId, on) as any[]
  const bySupplier = new Map<string, SupplierPrice>()
  for (const b of base) {
    const fx = fxRate(db, b.currency, on)
    bySupplier.set(b.supplier_id, { supplierId: b.supplier_id, supplierName: b.supplier_name, price: b.price, currency: b.currency,
      per: b.per, fx: fx.toString(), myrUnit: r5(new Decimal(b.price).div(b.per).mul(fx)).toString(), source: 'sap', effective: b.valid_from })
  }
  const seen = new Set<string>()
  for (const s of subs) {
    if (seen.has(s.supplier_id)) continue          // latest submission per supplier wins
    seen.add(s.supplier_id)
    const current = bySupplier.get(s.supplier_id)
    if (current && current.effective && current.effective > s.effective_date) continue   // SAP already has a newer price
    const fx = fxRate(db, s.currency, on)
    bySupplier.set(s.supplier_id, { supplierId: s.supplier_id, supplierName: s.supplier_name, price: s.price, currency: s.currency,
      per: String(s.per), fx: fx.toString(), myrUnit: r5(new Decimal(s.price).div(s.per).mul(fx)).toString(),
      source: 'submission', submissionId: s.id, effective: s.effective_date, reason: s.reason })
  }
  return [...bySupplier.values()]
}

export function unitCostRaw(sp: SupplierPrice[]): Decimal | null {
  if (!sp.length) return null
  return sp.reduce((a, s) => a.plus(s.myrUnit), new Decimal(0)).div(sp.length)
}

export interface CostedLine {
  itemNo: string, itemId: string, description: string, qty: string, unitCost: string | null, value: string, suppliers: SupplierPrice[]
}

export function costProduct(db: DB, productId: string, on: string, opt: CostOptions = {}): { lines: CostedLine[], total: string } {
  const lines = db.prepare(`SELECT l.*, i.description FROM bom_lines l JOIN items i ON i.id = l.item_id
    WHERE l.product_id = ? ORDER BY l.item_no`).all(productId) as any[]
  let total = new Decimal(0)
  const out: CostedLine[] = lines.map((l) => {
    const sp = supplierPrices(db, l.item_id, on, opt)
    const raw = unitCostRaw(sp)
    const value = raw ? r4(raw.mul(l.qty)) : new Decimal(0)
    total = total.plus(value)
    return { itemNo: l.item_no, itemId: l.item_id, description: l.description, qty: l.qty,
      unitCost: raw ? display5(raw).toFixed(5) : null, value: value.toFixed(4), suppliers: sp }
  })
  return { lines: out, total: total.toFixed(4) }
}

/** Re-costing without submissions on SAP's costing date must give SAP's own figures. */
export function checkAgainstSap(db: DB): { lines: number, matched: number, products: number, productsMatched: number, mismatches: string[] } {
  const products = db.prepare('SELECT id, sap_total, sap_costing_date FROM products WHERE sap_total IS NOT NULL').all() as any[]
  let lines = 0, matched = 0, pm = 0
  const mismatches: string[] = []
  for (const p of products) {
    const sap = db.prepare('SELECT item_no, sap_unit_cost, sap_value FROM bom_lines WHERE product_id = ?').all(p.id) as any[]
    const bySap = new Map(sap.map(s => [s.item_no, s]))
    // baseline only: no submissions at all
    const c = costProductBaseline(db, p.id, p.sap_costing_date)
    for (const l of c.lines) {
      lines++
      const s = bySap.get(l.itemNo)
      if (s && new Decimal(s.sap_value).eq(l.value) && new Decimal(s.sap_unit_cost).eq(l.unitCost!)) matched++
      else mismatches.push(`${p.id}/${l.itemNo}: ours ${l.unitCost}/${l.value}, SAP ${s?.sap_unit_cost}/${s?.sap_value}`)
    }
    if (new Decimal(p.sap_total).eq(c.total)) pm++
  }
  return { lines, matched, products: products.length, productsMatched: pm, mismatches: mismatches.slice(0, 20) }
}

function costProductBaseline(db: DB, productId: string, on: string) {
  const lines = db.prepare(`SELECT l.*, i.description FROM bom_lines l JOIN items i ON i.id = l.item_id
    WHERE l.product_id = ? ORDER BY l.item_no`).all(productId) as any[]
  let total = new Decimal(0)
  const out = lines.map((l) => {
    const base = db.prepare(`SELECT * FROM baseline_prices WHERE item_id = ? AND valid_from <= ? AND valid_to >= ?`).all(l.item_id, on, on) as any[]
    const units = base.map(b => r5(new Decimal(b.price).div(b.per).mul(fxRate(db, b.currency, on))))
    const raw = units.length ? units.reduce((a, u) => a.plus(u), new Decimal(0)).div(units.length) : null
    const value = raw ? r4(raw.mul(l.qty)) : new Decimal(0)
    total = total.plus(value)
    return { itemNo: l.item_no as string, value: value.toFixed(4), unitCost: raw ? display5(raw).toFixed(5) : null }
  })
  return { lines: out, total: total.toFixed(4) }
}
