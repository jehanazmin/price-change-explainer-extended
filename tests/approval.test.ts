import { describe, expect, it } from 'vitest'
import { createSubmission, currentPrice, decide, exportForSap, getSubmission } from '../server/lib/submissions.ts'
import { freshDb, future, users } from './helpers.ts'

const sub = (over: any = {}) => ({ itemId: '100009', price: '14.50', currency: 'MYR', per: 1, effectiveDate: future(10), reason: 'Stainless steel price up 8 percent', ...over })

describe('approval flow (PR-8)', () => {
  it('pending -> approved -> takes effect on its date -> exported once for SAP', async () => {
    const db = freshDb(); const u = await users(db)
    const s = createSubmission(db, u.kilat!, sub())!
    expect(s.status).toBe('pending')
    expect(s.previous).toEqual({ price: '13.88', currency: 'MYR', per: 1 })
    const a = decide(db, u.manager!, s.id, { decision: 'approve', reasonChecked: true, note: 'ok' })!
    expect(a.status).toBe('approved')
    expect(a.displayStatus).toBe('approved, scheduled')
    expect(currentPrice(db, '100007', '100009', future(9))!.price).toBe('13.88')     // not yet
    expect(currentPrice(db, '100007', '100009', future(10))!.price).toBe('14.5')    // from its date
    const e = exportForSap(db, u.manager!)
    expect(e.rows).toBe(1)
    expect(e.content).toContain('0000100007;000000000000100009;14,5;MYR;1;')
    expect(() => exportForSap(db, u.manager!)).toThrow(/No approved prices/)      // not exported twice
    const actions = (db.prepare('SELECT action FROM audit_log').all() as any[]).map(r => r.action)
    expect(actions).toEqual(expect.arrayContaining(['submission.create', 'submission.approve', 'price.change', 'export.sap']))
  })
  it('reject needs a reason; a decided submission cannot be decided again', async () => {
    const db = freshDb(); const u = await users(db)
    const s = createSubmission(db, u.kilat!, sub())!
    expect(() => decide(db, u.manager!, s.id, { decision: 'reject' })).toThrow()
    decide(db, u.manager!, s.id, { decision: 'reject', note: 'Need the steel index' })
    expect(getSubmission(db, s.id)!.decisionReason).toBe('Need the steel index')
    expect(() => decide(db, u.manager!, s.id, { decision: 'approve', reasonChecked: true })).toThrow(/already rejected/)
    // after a rejection the supplier may submit again for the same date
    expect(createSubmission(db, u.kilat!, sub())!.status).toBe('pending')
  })
  it('prevents double submissions and flags changes above the limit', async () => {
    const db = freshDb(); const u = await users(db)
    createSubmission(db, u.kilat!, sub())
    expect(() => createSubmission(db, u.kilat!, sub())).toThrow(/already have/)
    const big = createSubmission(db, u.kilat!, sub({ price: '20.00', effectiveDate: future(11) }))!
    expect(big.flagged).toBe(true)
    expect(big.flagReason).toMatch(/above the 30 % limit/)
  })
  it('history is kept: nothing is overwritten', async () => {
    const db = freshDb(); const u = await users(db)
    const s1 = createSubmission(db, u.kilat!, sub())!
    decide(db, u.manager!, s1.id, { decision: 'approve', reasonChecked: true })
    const s2 = createSubmission(db, u.kilat!, sub({ price: '14.80', effectiveDate: future(30) }))!
    expect(s2.previous!.price).toBe('14.5')
    expect(getSubmission(db, s1.id)!.price).toBe('14.5')
  })
  it('rejects past effective dates', async () => {
    const db = freshDb(); const u = await users(db)
    expect(() => createSubmission(db, u.kilat!, sub({ effectiveDate: '2020-01-01' }))).toThrow(/past/)
  })
})
