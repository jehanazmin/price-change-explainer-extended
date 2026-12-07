// PR-8 workflow: a supplier submits (pending) -> the item manager approves or rejects with a reason ->
// an approved price takes effect on its effective date. Double submissions are blocked by a unique index;
// a change above the flag limit (default 30 %) is flagged. Every step is in the audit trail.
import Decimal from 'decimal.js'
import { z } from 'zod'
import type { DB } from './db.ts'
import type { User } from './auth.ts'
import { audit } from './audit.ts'
import { fxRate } from './costing.ts'
import { isIsoDate, todayMY } from './time.ts'

export const CURRENCIES = ['MYR', 'USD', 'EUR', 'CNY'] as const

export class WorkflowError extends Error {
  status: number
  constructor(message: string, status = 400) { super(message); this.status = status }
}

export const submissionSchema = z.object({
  itemId: z.string().trim().regex(/^\d{1,18}$/, 'Choose an item'),
  price: z.string().trim().regex(/^\d{1,9}(\.\d{1,6})?$/, 'Price must be a number with up to 6 decimals, e.g. 12.50')
    .refine(p => { try { return new Decimal(p).gt(0) } catch { return false } }, 'Price must be more than 0'),
  currency: z.enum(CURRENCIES, { message: 'Choose a currency' }),
  per: z.coerce.number().refine(n => n === 1 || n === 100 || n === 1000, 'Price per must be 1, 100 or 1000 units'),
  effectiveDate: z.string().refine(isIsoDate, 'Effective date must be a date (YYYY-MM-DD)'),
  reason: z.string().trim().min(10, 'Please give the reason for the change (at least 10 characters)').max(500, 'Reason is too long (max 500 characters)'),
})
export type SubmissionInput = z.infer<typeof submissionSchema>

export const decisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reasonChecked: z.boolean().optional(),
  note: z.string().trim().max(500).optional().default(''),
}).superRefine((d, ctx) => {
  if (d.decision === 'reject' && d.note.length < 5) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Give the reason for rejecting (at least 5 characters)' })
  if (d.decision === 'approve' && !d.reasonChecked) ctx.addIssue({ code: 'custom', path: ['reasonChecked'], message: "Confirm that you checked the supplier's reason" })
})

export function flagLimitPct(): number {
  return Number(process.env.NUXT_CHANGE_FLAG_PCT || 30)
}

/** The supplier's price in force on a date: latest approved submission, else SAP's baseline. */
export function currentPrice(db: DB, supplierId: string, itemId: string, on: string) {
  const sub = db.prepare(`SELECT price, currency, per, effective_date, id FROM submissions
    WHERE supplier_id = ? AND item_id = ? AND status = 'approved' AND effective_date <= ?
    ORDER BY effective_date DESC, id DESC LIMIT 1`).get(supplierId, itemId, on) as any
  const base = db.prepare(`SELECT price, currency, per, valid_from FROM baseline_prices
    WHERE supplier_id = ? AND item_id = ? AND valid_from <= ? AND valid_to >= ? ORDER BY valid_from DESC LIMIT 1`).get(supplierId, itemId, on, on) as any
  if (sub && (!base || sub.effective_date >= base.valid_from)) return { price: sub.price as string, currency: sub.currency as string, per: Number(sub.per), since: sub.effective_date as string, source: `submission S${sub.id}` }
  if (base) return { price: base.price as string, currency: base.currency as string, per: Number(base.per), since: base.valid_from as string, source: 'SAP' }
  return null
}

export function suppliesItem(db: DB, supplierId: string, itemId: string): boolean {
  return !!db.prepare('SELECT 1 FROM baseline_prices WHERE supplier_id = ? AND item_id = ? LIMIT 1').get(supplierId, itemId)
}

export function supplierItems(db: DB, supplierId: string) {
  const items = db.prepare(`SELECT DISTINCT i.id, i.description, i.uom FROM baseline_prices b JOIN items i ON i.id = b.item_id
    WHERE b.supplier_id = ? ORDER BY i.id`).all(supplierId) as any[]
  const today = todayMY()
  return items.map(i => ({ ...i, current: currentPrice(db, supplierId, i.id, today) }))
}

function changePct(db: DB, prev: { price: string, currency: string, per: number }, input: SubmissionInput, on: string): Decimal | null {
  try {
    const p0 = new Decimal(prev.price).div(prev.per).mul(fxRate(db, prev.currency, on))
    const p1 = new Decimal(input.price).div(input.per).mul(fxRate(db, input.currency, on))
    if (p0.isZero()) return null
    return p1.minus(p0).div(p0).mul(100).toDecimalPlaces(2)
  }
  catch { return null }
}

export function createSubmission(db: DB, user: User, raw: unknown, requestId?: string) {
  if (user.role !== 'supplier' || !user.supplierId) throw new WorkflowError('Only supplier accounts can submit prices', 403)
  const input = submissionSchema.parse(raw)
  const today = todayMY()
  if (input.effectiveDate < today) throw new WorkflowError('Effective date cannot be in the past')
  if (input.effectiveDate > `${Number(today.slice(0, 4)) + 2}${today.slice(4)}`) throw new WorkflowError('Effective date is more than 2 years ahead')
  // PR-7: the supplier comes from the session, never from the request
  if (!suppliesItem(db, user.supplierId, input.itemId)) throw new WorkflowError('You can only submit prices for items you supply', 403)
  const prev = currentPrice(db, user.supplierId, input.itemId, input.effectiveDate)
  const pct = prev ? changePct(db, prev, input, input.effectiveDate) : null
  const limit = flagLimitPct()
  const reasons: string[] = []
  if (pct && pct.abs().gt(limit)) reasons.push(`change of ${pct.toFixed(2)} % is above the ${limit} % limit`)
  if (prev && prev.currency !== input.currency) reasons.push(`currency changed from ${prev.currency} to ${input.currency}`)
  if (prev && prev.per !== input.per) reasons.push(`price unit changed from per ${prev.per} to per ${input.per}`)
  try {
    const id = Number(db.prepare(`INSERT INTO submissions (supplier_id, item_id, price, currency, per, effective_date, reason,
      previous_price, previous_currency, previous_per, change_pct, flagged, flag_reason, submitted_by, submitted_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(user.supplierId, input.itemId, new Decimal(input.price).toString(),
      input.currency, input.per, input.effectiveDate, input.reason, prev?.price ?? null, prev?.currency ?? null, prev?.per ?? null,
      pct?.toString() ?? null, reasons.length ? 1 : 0, reasons.join('; ') || null, user.id, new Date().toISOString()).lastInsertRowid)
    audit(db, { actorId: user.id, actorEmail: user.email, action: 'submission.create', entity: 'submission', entityId: id,
      oldValue: prev, newValue: { item: input.itemId, price: input.price, currency: input.currency, per: input.per, effective: input.effectiveDate, flagged: reasons }, reason: input.reason, requestId })
    notify(db, { role: 'item_manager', subject: `New price submission S${id}${reasons.length ? ' (flagged)' : ''}`,
      body: `Supplier ${user.supplierId} submitted ${input.currency} ${input.price} per ${input.per} for item ${input.itemId} from ${input.effectiveDate}.` })
    return getSubmission(db, id)
  }
  catch (e: any) {
    if (String(e?.message).includes('UNIQUE')) throw new WorkflowError('You already have a pending or approved price for this item on this date. Wait for the decision or choose another date.', 409)
    throw e
  }
}

export function decide(db: DB, user: User, id: number, raw: unknown, requestId?: string) {
  if (user.role !== 'item_manager') throw new WorkflowError('Only item managers can approve or reject', 403)
  const d = decisionSchema.parse(raw)
  const s = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id) as any
  if (!s) throw new WorkflowError('No such submission', 404)
  if (s.status !== 'pending') throw new WorkflowError(`Submission is already ${s.status}`, 409)
  const status = d.decision === 'approve' ? 'approved' : 'rejected'
  const note = d.note || "Supplier's reason checked"
  const res = db.prepare(`UPDATE submissions SET status = ?, decided_by = ?, decided_at = ?, decision_reason = ?
    WHERE id = ? AND status = 'pending'`).run(status, user.id, new Date().toISOString(), note, id)
  if (res.changes !== 1) throw new WorkflowError('Submission was decided by someone else', 409)
  audit(db, { actorId: user.id, actorEmail: user.email, action: `submission.${d.decision}`, entity: 'submission', entityId: id,
    oldValue: { status: 'pending' }, newValue: { status }, reason: note, requestId })
  if (status === 'approved') {
    audit(db, { actorId: user.id, actorEmail: user.email, action: 'price.change', entity: 'item_price', entityId: `${s.supplier_id}/${s.item_id}`,
      oldValue: s.previous_price ? { price: s.previous_price, currency: s.previous_currency, per: s.previous_per } : null,
      newValue: { price: s.price, currency: s.currency, per: s.per, effective: s.effective_date, submission: id }, reason: s.reason, requestId })
  }
  notify(db, { userId: s.submitted_by, subject: `Your submission S${id} was ${status}`, body: `Item ${s.item_id}: ${s.currency} ${s.price} from ${s.effective_date}. Note: ${note}` })
  return getSubmission(db, id)
}

const SELECT = `SELECT x.*, s.name AS supplier_name, i.description AS item_description,
  ub.email AS submitted_by_email, ud.email AS decided_by_email
  FROM submissions x JOIN suppliers s ON s.id = x.supplier_id JOIN items i ON i.id = x.item_id
  JOIN users ub ON ub.id = x.submitted_by LEFT JOIN users ud ON ud.id = x.decided_by`

export function shape(r: any) {
  if (!r) return null
  const today = todayMY()
  const display = r.status === 'approved' ? (r.effective_date <= today ? 'in effect' : 'approved, scheduled') : r.status
  return { id: r.id, ref: `S${r.id}`, supplierId: r.supplier_id, supplierName: r.supplier_name, itemId: r.item_id, itemDescription: r.item_description,
    price: r.price, currency: r.currency, per: r.per, effectiveDate: r.effective_date, reason: r.reason, status: r.status, displayStatus: display,
    previous: r.previous_price ? { price: r.previous_price, currency: r.previous_currency, per: r.previous_per } : null,
    changePct: r.change_pct, flagged: !!r.flagged, flagReason: r.flag_reason, submittedAt: r.submitted_at, submittedBy: r.submitted_by_email,
    decidedAt: r.decided_at, decidedBy: r.decided_by_email, decisionReason: r.decision_reason, exportedBatch: r.exported_batch }
}

export const getSubmission = (db: DB, id: number) => shape(db.prepare(`${SELECT} WHERE x.id = ?`).get(id))

export function listSubmissions(db: DB, user: User, filter: { status?: string, limit?: number } = {}) {
  const where: string[] = []
  const args: unknown[] = []
  if (user.role === 'supplier') { where.push('x.supplier_id = ?'); args.push(user.supplierId) }   // PR-7: own data only
  else if (!['item_manager', 'procurement', 'admin'].includes(user.role)) throw new WorkflowError('Not allowed', 403)
  if (filter.status && ['pending', 'approved', 'rejected'].includes(filter.status)) { where.push('x.status = ?'); args.push(filter.status) }
  const sql = `${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY x.submitted_at DESC LIMIT ?`
  return (db.prepare(sql).all(...args, Math.min(filter.limit || 200, 500)) as any[]).map(shape)
}

export function notify(db: DB, n: { userId?: number, role?: string, subject: string, body: string }) {
  // Email is simulated: notifications are written to the outbox and shown on the page.
  db.prepare('INSERT INTO outbox (at, user_id, role, subject, body) VALUES (?, ?, ?, ?, ?)').run(new Date().toISOString(), n.userId ?? null, n.role ?? null, n.subject, n.body)
}

// ------------------------------------------------------------------- export for SAP (PR-9)
const sapNum = (d: string) => {
  const [i, f = ''] = new Decimal(d).toFixed().split('.')
  return `${i}${f ? ',' + f : ''}`
}
const sapDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`

export function exportForSap(db: DB, user: User, requestId?: string) {
  if (user.role !== 'item_manager') throw new WorkflowError('Only item managers can export', 403)
  const rows = db.prepare(`SELECT * FROM submissions WHERE status = 'approved' AND exported_batch IS NULL ORDER BY effective_date, id`).all() as any[]
  if (!rows.length) throw new WorkflowError('No approved prices waiting for SAP', 404)
  const lines = ['Vendor;Material;Net price;Crcy;Per;Valid from;Submission;Reason',
    ...rows.map(r => [r.supplier_id.padStart(10, '0'), r.item_id.padStart(18, '0'), sapNum(r.price), r.currency, r.per,
      sapDate(r.effective_date), `S${r.id}`, `"${String(r.reason).replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`].join(';'))]
  const content = lines.join('\r\n') + '\r\n'
  const fileName = `SAP_PRICE_UPDATE_${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.csv`
  const batch = db.transaction(() => {
    const id = Number(db.prepare('INSERT INTO export_batches (created_at, created_by, file_name, content, rows) VALUES (?, ?, ?, ?, ?)')
      .run(new Date().toISOString(), user.id, fileName, content, rows.length).lastInsertRowid)
    db.prepare(`UPDATE submissions SET exported_batch = ? WHERE id IN (${rows.map(() => '?').join(',')})`).run(id, ...rows.map(r => r.id))
    audit(db, { actorId: user.id, actorEmail: user.email, action: 'export.sap', entity: 'export_batch', entityId: id, newValue: { file: fileName, submissions: rows.map(r => `S${r.id}`) }, requestId })
    return id
  })()
  return { batch, fileName, content, rows: rows.length }
}
