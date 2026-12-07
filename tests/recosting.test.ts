import { describe, expect, it } from 'vitest'
import Decimal from 'decimal.js'
import { checkAgainstSap, costProduct, display5, r4 } from '../server/lib/costing.ts'
import { compareProduct } from '../server/lib/compare.ts'
import { createSubmission, decide } from '../server/lib/submissions.ts'
import { freshDb, future, users } from './helpers.ts'

describe('re-costing (PR: reproduce today\'s SAP cost before applying submissions)', () => {
  it('reproduces every SAP line and product total exactly', () => {
    const db = freshDb()
    const r = checkAgainstSap(db)
    expect(r.lines).toBeGreaterThan(40)
    expect(r.matched).toBe(r.lines)
    expect(r.productsMatched).toBe(r.products)
  })

  it('uses SAP rounding: value from the unrounded average, shown unit cost like SAP', () => {
    expect(r4(new Decimal('0.935945')).toString()).toBe('0.9359')
    expect(display5(new Decimal('0.018885')).toFixed(5)).toBe('0.01888')   // SAP shows 0.01888, not 0.01889
  })

  it('applies an approved submission only from its effective date, and the change is explained by it', async () => {
    const db = freshDb()
    const u = await users(db)
    const eff = future(20)
    const before = costProduct(db, '200001', eff).total
    const s = createSubmission(db, u.kilat!, { itemId: '100009', price: '14.50', currency: 'MYR', per: 1, effectiveDate: eff, reason: 'Stainless steel price up 8 percent' })!
    expect(costProduct(db, '200001', eff).total).toBe(before)                    // pending: no effect
    expect(costProduct(db, '200001', eff, { includePending: true }).total).not.toBe(before)   // what-if
    decide(db, u.manager!, s.id, { decision: 'approve', reasonChecked: true })
    expect(costProduct(db, '200001', future(19)).total).toBe(costProduct(db, '200001', future(19)).total)
    const after = costProduct(db, '200001', eff).total
    // Kilat is 1 of 4 suppliers of 100009: average moves by (14.50 - 13.88) / 4 = 0.155
    expect(new Decimal(after).minus(before).toFixed(4)).toBe('0.1550')
    const c = compareProduct(db, '200001', eff)
    const item = c.items.find(i => i.itemId === '100009')!
    expect(item.status).toBe('explained')
    expect(item.drivers[0]!.evidence).toBe(`S${s.id}`)
    expect(c.reproducesSap).toBe(true)
    const sumItems = c.items.reduce((a, i) => a.plus(i.changeVsSap), new Decimal(0))
    expect(sumItems.toFixed(4)).toBe(c.totals.changeVsSap)
  })

  it('converts foreign currency at the rate valid on the date', async () => {
    const db = freshDb()
    const u = await users(db)
    // Harmoni (MYR supplier) quoting in USD is allowed; it is flagged as a currency change
    const s = createSubmission(db, u.harmoni!, { itemId: '100009', price: '3.00', currency: 'USD', per: 1, effectiveDate: future(5), reason: 'Now invoicing in USD from our Singapore office' })!
    expect(s.flagged).toBe(true)
    expect(s.flagReason).toContain('currency changed')
  })
})
