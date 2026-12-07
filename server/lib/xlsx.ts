// Minimal, safe .xlsx reader: values, dates and fill colours. Formulas are never evaluated (we read the
// cached value only); size and cell limits stop "zip bomb" style files.
import { unzipSync, strFromU8 } from 'fflate'

export const MAX_XLSX_BYTES = 10 * 1024 * 1024
const MAX_UNZIPPED = 60 * 1024 * 1024
const MAX_CELLS = 200_000

export interface Cell { value: string | number | Date | null, fill: string | null, formula: boolean }
export interface Sheet { name: string, rows: Map<number, Map<number, Cell>> }

export class XlsxError extends Error {}

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&')

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`))
  return m ? decode(m[1]!) : null
}

function colIndex(ref: string): number {
  let n = 0
  for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

const BUILTIN_DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])

function excelDate(serial: number): Date {
  return new Date(Math.round((serial - 25569) * 86400 * 1000))
}

export function readXlsx(buf: Uint8Array): Sheet[] {
  if (buf.byteLength > MAX_XLSX_BYTES) throw new XlsxError('file larger than 10 MB')
  let files: Record<string, Uint8Array>
  let total = 0
  try {
    files = unzipSync(buf, {
      filter: (f) => {
        total += f.originalSize
        if (total > MAX_UNZIPPED) throw new XlsxError('file expands to more than 60 MB')
        return /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(f.name)
      },
    })
  }
  catch (e) {
    if (e instanceof XlsxError) throw e
    throw new XlsxError('not a valid .xlsx file')
  }
  const text = (n: string) => (files[n] ? strFromU8(files[n]!) : '')
  if (!files['xl/workbook.xml']) throw new XlsxError('not a valid .xlsx file (no workbook)')

  const shared: string[] = []
  for (const si of text('xl/sharedStrings.xml').match(/<si>[\s\S]*?<\/si>/g) || []) {
    shared.push(decode((si.match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join('')))
  }

  // styles: cellXfs index -> (fill colour, is date format)
  const styles = text('xl/styles.xml')
  const customFmt = new Map<number, string>()
  for (const nf of styles.match(/<numFmt [^>]*>/g) || []) customFmt.set(+attr(nf, 'numFmtId')!, attr(nf, 'formatCode') || '')
  const fills = (styles.match(/<fills[^>]*>([\s\S]*?)<\/fills>/)?.[1]?.match(/<fill>[\s\S]*?<\/fill>|<fill\/>/g) || [])
    .map((f) => {
      if (!/patternType="solid"/.test(f)) return null
      const fg = f.match(/<fgColor [^>]*>/)?.[0]
      return fg ? attr(fg, 'rgb') : null
    })
  const xfs = (styles.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1]?.match(/<xf [^>]*?(\/>|>)/g) || []).map((xf) => {
    const fmt = +(attr(xf, 'numFmtId') || 0)
    const code = customFmt.get(fmt) || ''
    const isDate = BUILTIN_DATE_FORMATS.has(fmt) || (/[dy]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, '')) && !/^General$/i.test(code))
    return { fill: fills[+(attr(xf, 'fillId') || 0)] || null, isDate }
  })

  const rels = new Map<string, string>()
  for (const r of text('xl/_rels/workbook.xml.rels').match(/<Relationship [^>]*>/g) || []) rels.set(attr(r, 'Id')!, attr(r, 'Target')!)
  const sheets: Sheet[] = []
  let cells = 0
  for (const s of text('xl/workbook.xml').match(/<sheet [^>]*>/g) || []) {
    const target = rels.get(attr(s, 'r:id')!) || ''
    const path = 'xl/' + target.replace(/^\/?xl\//, '')
    const xml = text(path)
    const rows = new Map<number, Map<number, Cell>>()
    for (const c of xml.match(/<c [^>]*?(\/>|>[\s\S]*?<\/c>)/g) || []) {
      if (++cells > MAX_CELLS) throw new XlsxError('too many cells')
      const open = c.match(/<c [^>]*?>/)![0]
      const ref = attr(open, 'r')!
      const r = +ref.replace(/[A-Z]+/g, '')
      const col = colIndex(ref)
      const t = attr(open, 't')
      const st = xfs[+(attr(open, 's') || 0)] || { fill: null, isDate: false }
      const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1]
      const inline = c.match(/<is>[\s\S]*?<\/is>/)?.[0]
      let value: Cell['value'] = null
      if (t === 's' && v != null) value = shared[+v] ?? null
      else if (t === 'inlineStr' && inline) value = decode(inline.replace(/<[^>]+>/g, ''))
      else if (t === 'str' && v != null) value = decode(v)
      else if (t === 'b' && v != null) value = v === '1' ? 'TRUE' : 'FALSE'
      else if (v != null) value = st.isDate ? excelDate(+v) : +v
      if (!rows.has(r)) rows.set(r, new Map())
      rows.get(r)!.set(col, { value, fill: st.fill, formula: /<f[ >]/.test(c) })
    }
    sheets.push({ name: attr(s, 'name') || 'Sheet', rows })
  }
  return sheets
}

export function cellText(c: Cell | undefined): string | null {
  if (!c || c.value == null) return null
  if (c.value instanceof Date) return c.value.toISOString().slice(0, 10)
  const s = String(c.value).trim()
  return s ? s.slice(0, 500) : null
}
