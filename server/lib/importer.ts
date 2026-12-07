// PR-9 legacy link: import items, suppliers, BOM and cost data from the exported files (read only).
// Safe to run again: legacy tables are refreshed; accounts, submissions and the audit trail are never touched.
// A supplier or item that SAP does not know is kept (flagged), not dropped.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import Decimal from 'decimal.js'
import type { DB } from './db.ts'
import { checkAgainstSap } from './costing.ts'
import { EXPORT_FILES, readConditions, readCostedBom, readFx, readMaterials, readVendors } from './legacy/sap.ts'
import { matchVendor, readOldBom, readPriceList, type PriceEntry } from './legacy/excel.ts'
import { audit } from './audit.ts'

export interface ImportResult { runId: number, status: 'ok' | 'failed', counts: Record<string, number>, issues: number, cleaned?: number, recost?: ReturnType<typeof checkAgainstSap>, error?: string }

const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex')

export function runImport(db: DB, exportDir: string, companyDir: string, actor?: { id?: number, email?: string }): ImportResult {
  const started = new Date().toISOString()
  const runId = Number(db.prepare(`INSERT INTO import_runs (started_at, status) VALUES (?, 'running')`).run(started).lastInsertRowid)
  const issues: { kind: string, ref: string, message: string }[] = []
  try {
    const missing = Object.values(EXPORT_FILES).filter(f => !existsSync(join(exportDir, f)))
    if (missing.length) throw new Error('missing SAP export files: ' + missing.join(', '))
    const plDir = join(companyDir, 'price_lists')
    const obDir = join(companyDir, 'Old Product Bom')
    if (!existsSync(plDir) || !existsSync(obDir)) throw new Error("company folder must contain 'price_lists' and 'Old Product Bom'")

    const files = [...Object.values(EXPORT_FILES).map(f => join(exportDir, f)),
      ...readdirSync(plDir).filter(f => f.endsWith('.xlsx')).map(f => join(plDir, f)),
      ...readdirSync(obDir).filter(f => f.endsWith('.xlsx')).map(f => join(obDir, f))]
    const fileInfo = files.map(f => ({ name: f.split(/[\\/]/).slice(-2).join('/'), size: statSync(f).size, sha256: sha(f) }))

    const vendors = readVendors(exportDir)
    const materials = readMaterials(exportDir)
    const fx = readFx(exportDir)
    const conditions = readConditions(exportDir)
    const costed = readCostedBom(exportDir)
    const priceEntries: PriceEntry[] = []
    for (const f of readdirSync(plDir).filter(f => f.endsWith('.xlsx')).sort()) {
      try {
        const r = readPriceList(join(plDir, f))
        priceEntries.push(...r.entries)
        r.problems.forEach(p => issues.push({ kind: 'file_problem', ref: f, message: p }))
      }
      catch (e: any) { issues.push({ kind: 'file_problem', ref: f, message: String(e.message || e) }) }
    }
    const oldBoms = readdirSync(obDir).filter(f => f.endsWith('.xlsx')).sort().map((f) => {
      try { return readOldBom(join(obDir, f)) }
      catch (e: any) { issues.push({ kind: 'file_problem', ref: f, message: String(e.message || e) }); return null }
    }).filter(Boolean) as ReturnType<typeof readOldBom>[]

    const vendorNames = new Map(vendors.map(v => [v.id, v.name]))
    const materialIds = new Set(materials.map(m => m.id))
    const itemVendors = new Map<string, Map<string, string>>()
    for (const c of conditions) {
      if (!itemVendors.has(c.material)) itemVendors.set(c.material, new Map())
      itemVendors.get(c.material)!.set(c.vendor, vendorNames.get(c.vendor) || c.vendorName)
    }
    // link price-list rows to SAP vendors
    const unknownSuppliers = new Map<string, string>()
    const linked = priceEntries.map((e) => {
      let v = matchVendor(e.supplierRaw, itemVendors.get(e.material) || new Map())
      if (!v) v = matchVendor(e.supplierRaw, vendorNames)
      const ref = `${e.file} / sheet '${e.sheet}' / row ${e.row}`
      if (!v) {
        const id = 'X-' + e.supplierRaw.toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
        unknownSuppliers.set(id, e.supplierRaw)
        issues.push({ kind: 'unknown_supplier', ref, message: `supplier '${e.supplierRaw}' is not known in SAP (kept, flagged)` })
        v = id
      }
      if (!materialIds.has(e.material)) issues.push({ kind: 'unknown_item', ref, message: `item ${e.material} is not known in SAP (kept, flagged)` })
      e.issues.forEach(m => issues.push({ kind: 'file_problem', ref, message: m }))
      e.cleaned.forEach(m => issues.push({ kind: 'cleaned', ref, message: m }))   // automatic fix, not a problem
      return { ...e, vendor: v, ref }
    })

    db.transaction(() => {
      const upSup = db.prepare(`INSERT INTO suppliers (id, name, country, currency, known_in_sap) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, country = excluded.country, currency = excluded.currency, known_in_sap = excluded.known_in_sap`)
      for (const v of vendors) upSup.run(v.id, v.name, v.country, v.currency, 1)
      for (const [id, name] of unknownSuppliers) upSup.run(id, name, null, null, 0)
      const upItem = db.prepare(`INSERT INTO items (id, description, uom, type, known_in_sap) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET description = excluded.description, uom = excluded.uom, type = excluded.type, known_in_sap = excluded.known_in_sap`)
      for (const m of materials) upItem.run(m.id, m.description, m.uom, m.type, 1)
      for (const e of linked) if (!materialIds.has(e.material)) upItem.run(e.material, `(unknown item ${e.material})`, null, 'ROH', 0)
      for (const l of costed.lines) if (!materialIds.has(l.component)) {
        upItem.run(l.component, l.componentDesc, l.uom, 'ROH', 0)
        issues.push({ kind: 'unknown_item', ref: l.source, message: `BOM component ${l.component} is not in SE16_MARA (kept, flagged)` })
      }

      db.exec('DELETE FROM baseline_prices; DELETE FROM fx_rates; DELETE FROM bom_lines; DELETE FROM old_bom_lines; DELETE FROM old_boms;')
      const insFx = db.prepare('INSERT INTO fx_rates (currency, valid_from, rate) VALUES (?, ?, ?)')
      for (const r of fx) insFx.run(r.currency, r.validFrom, r.rate.toString())

      const insBase = db.prepare(`INSERT INTO baseline_prices (supplier_id, item_id, price, currency, per, valid_from, valid_to, sap_price, source, remark)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      for (const c of conditions) {
        // precise price: price-list row for this supplier and item at the SAP validity start that agrees to 2 decimals
        const cands = linked.filter(e => e.vendor === c.vendor && e.material === c.material && e.price && e.effective <= c.validFrom)
          .sort((a, b) => (a.effective < b.effective ? 1 : a.effective > b.effective ? -1 : b.row - a.row))
        const match = cands.find(e => e.price!.toDecimalPlaces(2).eq(c.price.toDecimalPlaces(2)))
        if (!match) issues.push({ kind: 'price_conflict', ref: c.source, message: `no price-list row matches SAP price ${c.price} ${c.currency} (vendor ${c.vendor}, item ${c.material}, from ${c.validFrom}); SAP's rounded price used` })
        const later = linked.filter(e => e.vendor === c.vendor && e.material === c.material && e.price && e.effective > c.validFrom && e.effective <= c.validTo
          && (!costed.costingDate || e.effective <= costed.costingDate)   // later quotes are not in SAP yet: not a conflict
          && !e.price.toDecimalPlaces(2).eq(c.price.toDecimalPlaces(2)))
        for (const l of later) issues.push({ kind: 'price_conflict', ref: l.ref, message: `price list has ${l.price} ${l.currency} from ${l.effective}, but SAP still has ${c.price} ${c.currency} (${c.source})` })
        insBase.run(c.vendor, c.material, (match?.price ?? c.price).toString(), c.currency, c.per.toString(), c.validFrom, c.validTo,
          c.price.toString(), match ? `${c.source}; ${match.ref}` : c.source, match?.remark ?? null)
      }

      const upProd = db.prepare(`INSERT INTO products (id, description, sap_total, sap_costing_date) VALUES (?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET description = excluded.description, sap_total = excluded.sap_total, sap_costing_date = excluded.sap_costing_date`)
      const insLine = db.prepare('INSERT INTO bom_lines (product_id, item_no, item_id, qty, uom, sap_unit_cost, sap_value, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      const seen = new Set<string>()
      for (const l of costed.lines) {
        if (!seen.has(l.product)) { upProd.run(l.product, l.productDesc, costed.totals.get(l.product)?.toString() ?? null, costed.costingDate); seen.add(l.product) }
        insLine.run(l.product, l.item, l.component, l.qty.toString(), l.uom, l.unitCost?.toString() ?? null, l.value?.toString() ?? null, l.source)
      }
      const insOld = db.prepare('INSERT INTO old_boms (product_id, costing_date, total, source) VALUES (?, ?, ?, ?)')
      const insOldLine = db.prepare('INSERT OR REPLACE INTO old_bom_lines (product_id, item_id, qty, unit_cost, ext_cost, source) VALUES (?, ?, ?, ?, ?, ?)')
      for (const ob of oldBoms) {
        if (!seen.has(ob.product)) { issues.push({ kind: 'unknown_item', ref: ob.file, message: `product ${ob.product} is not in the SAP costed BOM (kept, flagged)` }); upProd.run(ob.product, `(product ${ob.product})`, null, null) }
        insOld.run(ob.product, ob.costingDate, ob.total?.toString() ?? null, `${ob.file} / sheet '${ob.sheet}'`)
        for (const i of ob.items) insOldLine.run(ob.product, i.component, i.qty.toString(), i.unitCost.toString(), i.extCost.toString(), `${ob.file} / sheet '${ob.sheet}' / row ${i.row}`)
      }
      const insIssue = db.prepare('INSERT INTO import_issues (run_id, kind, ref, message) VALUES (?, ?, ?, ?)')
      for (const i of issues) insIssue.run(runId, i.kind, i.ref, i.message)
      const counts = { suppliers: vendors.length, unknownSuppliers: unknownSuppliers.size, items: materials.length, conditions: conditions.length,
        priceListRows: priceEntries.length, products: seen.size, bomLines: costed.lines.length, oldBoms: oldBoms.length, fxRates: fx.length }
      db.prepare(`UPDATE import_runs SET files = ?, counts = ?, sap_costing_date = ? WHERE id = ?`).run(JSON.stringify(fileInfo), JSON.stringify(counts), costed.costingDate, runId)
    })()

    // Keeping SAP in step: approved prices exported for SAP and already effective on SAP's costing date
    // should now be in SAP's price conditions. If not, the item manager has not entered them yet.
    if (costed.costingDate) {
      const due = db.prepare(`SELECT id, supplier_id, item_id, price, currency, per, effective_date FROM submissions
        WHERE status = 'approved' AND exported_batch IS NOT NULL AND effective_date <= ?`).all(costed.costingDate) as any[]
      const insIssue = db.prepare('INSERT INTO import_issues (run_id, kind, ref, message) VALUES (?, ?, ?, ?)')
      for (const d of due) {
        const sap = conditions.find(c => c.vendor === d.supplier_id && c.material === d.item_id && c.validFrom <= costed.costingDate! && c.validTo >= costed.costingDate!)
        const inSap = sap && sap.currency === d.currency && sap.per.eq(d.per) && sap.price.toDecimalPlaces(2).eq(new Decimal(d.price).toDecimalPlaces(2))
        if (!inSap) insIssue.run(runId, 'sap_not_updated', `S${d.id}`, `approved ${d.currency} ${d.price}/${d.per} from ${d.effective_date} (supplier ${d.supplier_id}, item ${d.item_id}) is not in SAP yet; SAP has ${sap ? `${sap.currency} ${sap.price}/${sap.per}` : 'no price'}`)
      }
    }
    const recost = checkAgainstSap(db)
    db.prepare(`UPDATE import_runs SET status = 'ok', finished_at = ?, recost_check = ? WHERE id = ?`).run(new Date().toISOString(), JSON.stringify(recost), runId)
    const counts = JSON.parse((db.prepare('SELECT counts FROM import_runs WHERE id = ?').get(runId) as any).counts)
    audit(db, { actorId: actor?.id, actorEmail: actor?.email || 'system', action: 'import.run', entity: 'import_run', entityId: runId, newValue: { counts, issues: issues.length, recost: `${recost.matched}/${recost.lines}` } })
    return { runId, status: 'ok', counts, issues: issues.filter(i => i.kind !== 'cleaned').length, cleaned: issues.filter(i => i.kind === 'cleaned').length, recost }
  }
  catch (e: any) {
    const msg = String(e?.message || e)
    db.prepare(`UPDATE import_runs SET status = 'failed', finished_at = ?, error = ? WHERE id = ?`).run(new Date().toISOString(), msg, runId)
    audit(db, { actorId: actor?.id, actorEmail: actor?.email || 'system', action: 'import.failed', entity: 'import_run', entityId: runId, reason: msg })
    return { runId, status: 'failed', counts: {}, issues: issues.length, error: msg }
  }
}

export const decimalOk = (s: string) => { try { return new Decimal(s).isFinite() } catch { return false } }
