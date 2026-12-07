// Read the SAP list exports (read only). Same rules as Scenario 1:
// semicolon CSV printed as pages, German numbers ("1.000" = 1000, "0,70012"), trailing minus ("2,06-"),
// material numbers padded to 18 digits, SE16 downloads tab separated, TCURR dates inverted.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import Decimal from 'decimal.js'

export const EXPORT_FILES = {
  costedBom: 'SAP_EXPORT_COSTED_BOM.csv',
  conditions: 'SAP_EXPORT_PRICE_CONDITIONS.csv',
  vendors: 'SE16_LFA1.txt',
  materials: 'SE16_MARA.txt',
  fx: 'SE16_TCURR.txt',
} as const
const MAX_BYTES = 20 * 1024 * 1024

export function readLines(path: string): string[] {
  if (statSync(path).size > MAX_BYTES) throw new Error(`${path}: larger than 20 MB`)
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
}

export function sapNumber(text: string | undefined): Decimal | null {
  let s = (text || '').trim()
  if (!s) return null
  const neg = s.endsWith('-')
  if (neg) s = s.slice(0, -1)
  const v = new Decimal(s.replace(/\./g, '').replace(',', '.'))
  return neg ? v.neg() : v
}

export function sapDate(text: string): string {
  const [d, m, y] = text.trim().split('.')
  return `${y}-${m!.padStart(2, '0')}-${d!.padStart(2, '0')}`
}

export const stripZeros = (s: string) => s.trim().replace(/^0+/, '') || '0'

function* dataRows(path: string, headerFirst: string): Generator<[number, Record<string, string>]> {
  let header: string[] | null = null
  const lines = readLines(path)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (!line.trim() || /^;*$/.test(line.trim())) continue
    const f = line.split(';').map(x => x.trim())
    if (f[0] === headerFirst) { header = f; continue }
    if (!header || f[0]!.startsWith('-') || f[0]!.startsWith('*') || !/^\d/.test(f[0]!)) continue
    if (f.length < header.length) throw new Error(`${path} line ${i + 1}: expected ${header.length} columns`)
    yield [i + 1, Object.fromEntries(header.map((h, k) => [h, f[k]!]))]
  }
}

export interface BomLine { product: string, productDesc: string, item: string, component: string, componentDesc: string, qty: Decimal, uom: string, unitCost: Decimal | null, value: Decimal | null, source: string }

export function readCostedBom(dir: string): { lines: BomLine[], totals: Map<string, Decimal>, costingDate: string | null } {
  const path = join(dir, EXPORT_FILES.costedBom)
  const lines: BomLine[] = []
  for (const [no, r] of dataRows(path, 'Product')) {
    lines.push({ product: stripZeros(r.Product!), productDesc: r['Product description']!, item: r.Item!,
      component: stripZeros(r.Component!), componentDesc: r['Component description']!, qty: sapNumber(r.Qty)!,
      uom: r.UoM!, unitCost: sapNumber(r['Unit cost']), value: sapNumber(r.Value), source: `${EXPORT_FILES.costedBom} line ${no}` })
  }
  const totals = new Map<string, Decimal>()
  let costingDate: string | null = null
  for (const line of readLines(path)) {
    const f = line.split(';').map(x => x.trim())
    if (f[0] === '*' && f[4]?.startsWith('Material cost')) totals.set(stripZeros(f[4].split(' ').pop()!.replace(':', '')), sapNumber(f[8])!)
    const m = line.match(/Costing date:\s*([\d.]+)/)
    if (m && !costingDate) costingDate = sapDate(m[1]!)
  }
  return { lines, totals, costingDate }
}

export interface Condition { vendor: string, vendorName: string, material: string, price: Decimal, currency: string, per: Decimal, uom: string, validFrom: string, validTo: string, source: string }

export function readConditions(dir: string): Condition[] {
  const out: Condition[] = []
  for (const [no, r] of dataRows(join(dir, EXPORT_FILES.conditions), 'Vendor')) {
    out.push({ vendor: stripZeros(r.Vendor!), vendorName: r['Vendor name']!, material: stripZeros(r.Material!),
      price: sapNumber(r['Net price'])!, currency: r.Crcy!, per: sapNumber(r.Per)!, uom: r.UoM!,
      validFrom: sapDate(r['Valid from']!), validTo: sapDate(r['Valid to']!), source: `${EXPORT_FILES.conditions} line ${no}` })
  }
  return out
}

function se16(path: string): Record<string, string>[] {
  let header: string[] | null = null
  const out: Record<string, string>[] = []
  for (const line of readLines(path)) {
    if (!line.includes('\t')) continue
    const cells = line.split('\t').map(x => x.trim())
    if (!header) { header = cells; continue }
    out.push(Object.fromEntries(header.map((h, k) => [h, cells[k] ?? ''])))
  }
  if (!header) throw new Error(`${path}: no table header`)
  return out
}

export const readVendors = (dir: string) => se16(join(dir, EXPORT_FILES.vendors)).map(r => ({ id: stripZeros(r.LIFNR!), name: r.NAME1!, country: r.LAND1!, currency: r.WAERS! }))
export const readMaterials = (dir: string) => se16(join(dir, EXPORT_FILES.materials)).map(r => ({ id: stripZeros(r.MATNR!), type: r.MTART!, description: r.MAKTX!, uom: r.MEINS! }))

export function readFx(dir: string): { currency: string, validFrom: string, rate: Decimal }[] {
  return se16(join(dir, EXPORT_FILES.fx)).filter(r => r.TCURR === 'MYR').map((r) => {
    const s = String(99999999 - Number(r.GDATU))
    return { currency: r.FCURR!, validFrom: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`,
      rate: new Decimal(r.UKURS!).mul(r.TFACT || 1).div(r.FFACT || 1) }
  })
}
