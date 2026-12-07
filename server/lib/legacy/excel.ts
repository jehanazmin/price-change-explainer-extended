// The company's own Excel files: the item manager's price lists (4 layouts) and last year's costing sheets.
// Same rules as Scenario 1, including prices typed as text ("MYR 8.14") and "pc" as the price unit.
import { readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import Decimal from 'decimal.js'
import { cellText, readXlsx, MAX_XLSX_BYTES, type Cell, type Sheet } from '../xlsx.ts'

const HEADER_MAP: Record<string, string> = {
  'date': 'date', 'eff. date': 'date', 'effective': 'date',
  'supplier': 'supplier', 'supplier name': 'supplier', 'vendor': 'supplier',
  'cur': 'currency', 'ccy': 'currency', 'curr': 'currency',
  'price': 'price', 'unit price': 'price', 'new price': 'price', 'after': 'price',
  'per': 'per', 'uom qty': 'per',
  'why': 'remark', 'supplier remarks': 'remark', 'reason (supplier)': 'remark', 'remarks': 'remark',
}
const PENDING_FILL = new Set(['00FFF2CC', 'FFFFF2CC', 'FFFFFF00', '00FFFF00'])
const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }
const PER_WORDS = new Set(['pc', 'pcs', 'ea', 'each', 'unit'])

export function parseDate(v: Cell['value']): string | null {
  if (v == null) return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/)
  if (m && MONTHS[m[2]!.toLowerCase()]) {
    const y = +m[3]! < 100 ? 2000 + +m[3]! : +m[3]!
    return `${y}-${String(MONTHS[m[2]!.toLowerCase()]).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
  }
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/)   // day first (Malaysian usage)
  if (m) return `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

export function parseAmount(v: Cell['value']): { value: Decimal | null, currency: string | null, wasText: boolean } {
  if (v == null || v === '') return { value: null, currency: null, wasText: false }
  if (typeof v === 'number') return { value: new Decimal(String(v)), currency: null, wasText: false }
  const s = String(v).trim()
  if (PER_WORDS.has(s.toLowerCase())) return { value: new Decimal(1), currency: null, wasText: true }
  const m = s.match(/^(?:(MYR|RM|USD|EUR|CNY|RMB)\s*)?([-+]?[\d,]*\.?\d+)\s*(MYR|USD|EUR|CNY|RMB)?$/i)
  if (!m) return { value: null, currency: null, wasText: true }
  const cur = (m[1] || m[3] || '').toUpperCase()
  return { value: new Decimal(m[2]!.replace(/,/g, '')), currency: ({ RM: 'MYR', RMB: 'CNY' } as Record<string, string>)[cur] || cur || null, wasText: true }
}

export interface PriceEntry {
  material: string, supplierRaw: string, effective: string, currency: string | null, price: Decimal | null,
  per: Decimal | null, remark: string | null, pending: boolean, file: string, sheet: string, row: number,
  issues: string[]    // real problems: a person should check them
  cleaned: string[]   // formatting fixed automatically (kept for traceability)
}

function open(path: string): Sheet[] {
  if (!path.toLowerCase().endsWith('.xlsx')) throw new Error(`${basename(path)}: only .xlsx files are accepted`)
  if (statSync(path).size > MAX_XLSX_BYTES) throw new Error(`${basename(path)}: larger than 10 MB`)
  return readXlsx(readFileSync(path))
}

const looksFormula = (s: string | null) => !!s && (/^[=@]/.test(s) || (/^[+-]/.test(s) && /[(|!]/.test(s)))

export function readPriceList(path: string): { entries: PriceEntry[], problems: string[] } {
  const file = basename(path)
  const material = file.match(/^PriceList_(\d+)_/)?.[1]
  if (!material) return { entries: [], problems: [`${file}: no item number in the file name`] }
  const entries: PriceEntry[] = []
  const problems: string[] = []
  for (const sh of open(path)) {
    let headerRow = 0
    const cols = new Map<number, string>()
    for (const [r, row] of [...sh.rows].filter(([r]) => r <= 15)) {
      const m = new Map<number, string>()
      for (const [c, cell] of row) { const k = cellText(cell)?.toLowerCase(); if (k && HEADER_MAP[k]) m.set(c, HEADER_MAP[k]) }
      const vals = new Set(m.values())
      if (vals.has('date') && vals.has('supplier') && vals.has('price')) { headerRow = r; for (const [c, f] of m) cols.set(c, f); break }
    }
    if (!headerRow) continue
    let lastSupplier: string | null = null
    for (const [r, row] of [...sh.rows].filter(([r]) => r > headerRow).sort((a, b) => a[0] - b[0])) {
      const get = (f: string) => { for (const [c, name] of cols) if (name === f) return row.get(c); return undefined }
      const dateCell = get('date')
      const supplierText = cellText(get('supplier'))
      if ([...row.values()].every(c => c.value == null)) continue
      if (cellText(dateCell)?.startsWith('---') || supplierText?.startsWith('---')) continue
      const supplier = supplierText ?? lastSupplier
      if (supplierText) lastSupplier = supplierText
      const effective = parseDate(dateCell?.value ?? null)
      if (!effective) { problems.push(`${file} row ${r}: unreadable date, row skipped`); continue }
      const issues: string[] = []
      const cleaned: string[] = []
      const remark = cellText(get('remark'))
      if (looksFormula(remark) || looksFormula(supplierText)) issues.push('cell text looks like a spreadsheet formula; kept as plain text')
      const price = parseAmount(get('price')?.value ?? null)
      const per = parseAmount(get('per')?.value ?? null)
      const currency = cellText(get('currency'))?.toUpperCase() ?? null
      if (price.wasText && price.value) cleaned.push(`price typed as text '${get('price')?.value}' - read as ${price.value}`)
      if (per.wasText && per.value) cleaned.push(`price unit typed as '${get('per')?.value}' - read as per 1`)
      if (price.currency && currency && price.currency !== currency) issues.push(`currency column says ${currency} but the price says ${price.currency}`)
      const yellow = [...row.values()].some(c => c.fill && PENDING_FILL.has(c.fill))
      const pending = yellow || price.value == null
      entries.push({ material, supplierRaw: supplier || '', effective, currency, price: pending ? null : price.value,
        per: per.value, remark, pending, file, sheet: sh.name, row: r, issues, cleaned })
    }
  }
  if (!entries.length) problems.push(`${file}: no price table found`)
  return { entries, problems }
}

export interface OldBom {
  product: string, costingDate: string | null, total: Decimal | null, file: string, sheet: string,
  items: { component: string, qty: Decimal, unitCost: Decimal, extCost: Decimal, row: number }[]
}

export function readOldBom(path: string): OldBom {
  const file = basename(path)
  const product = file.match(/^OldBOM_FY\d{4}_(\d+)_/)?.[1] || ''
  const sheets = open(path)
  const sh = sheets.find(s => s.name.toLowerCase().startsWith('costing')) || sheets[0]!
  let headerRow = 0
  const col: Record<string, number> = {}
  let costingDate: string | null = null
  for (const [r, row] of sh.rows) {
    for (const [c, cell] of row) {
      const t = cellText(cell)?.toLowerCase()
      if (t?.startsWith('costing date')) costingDate = parseDate(row.get(c + 1)?.value ?? null)
    }
    const labels = new Map([...row].map(([c, cell]) => [cellText(cell)?.toLowerCase(), c]))
    if (labels.has('item') && labels.has('ext. cost')) {
      headerRow = r
      for (const [k, c] of labels) if (k) col[k] = c
      break
    }
  }
  if (!headerRow) throw new Error(`${file}: costing table header not found`)
  const items: OldBom['items'] = []
  let total: Decimal | null = null
  for (const [r, row] of [...sh.rows].filter(([r]) => r > headerRow).sort((a, b) => a[0] - b[0])) {
    const first = cellText(row.get(1))?.toUpperCase() || ''
    if (first.startsWith('TOTAL MATERIAL')) { total = parseAmount(row.get(col['ext. cost']!)?.value ?? null).value; continue }
    const part = cellText(row.get(col['part no']!))
    if (!part) continue
    items.push({ component: part, qty: parseAmount(row.get(col.qty!)?.value ?? null).value!,
      unitCost: parseAmount(row.get(col['unit cost (avg)']!)?.value ?? null).value!,
      extCost: parseAmount(row.get(col['ext. cost']!)?.value ?? null).value!, row: r })
  }
  return { product, costingDate, total, file, sheet: sh.name, items }
}

// supplier name matching ('Ningbo Sunrise' -> 'NINGBO SUNRISE METAL CO LTD')
const NOISE = /\b(SDN|BHD|CO|LTD|GMBH|INC|JSC|CORP|PTE|LIMITED)\b/g
const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(NOISE, ' ').split(/\s+/).filter(Boolean)

export function matchVendor(raw: string, candidates: Map<string, string>): string | null {
  const words = norm(raw)
  if (!words.length) return null
  const hits = [...candidates].filter(([, name]) => {
    const sw = norm(name)
    return words.length <= sw.length && words.every((w, i) => sw[i]!.startsWith(w))
  })
  return hits.length === 1 ? hits[0]![0] : null
}
