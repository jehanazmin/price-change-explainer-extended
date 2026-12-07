import { describe, expect, it } from 'vitest'
import { submissionSchema, decisionSchema } from '../server/lib/submissions.ts'
import { passwordSchema, newUserSchema } from '../server/lib/auth.ts'
import { isIsoDate, todayMY } from '../server/lib/time.ts'

const ok = { itemId: '100009', price: '14.50', currency: 'MYR', per: 1, effectiveDate: '2027-01-01', reason: 'Steel price up eight percent' }

describe('price validation (PR-10)', () => {
  it('accepts a correct submission', () => { expect(submissionSchema.safeParse(ok).success).toBe(true) })
  it.each([
    ['price text', { price: 'abc' }], ['price zero', { price: '0' }], ['price negative', { price: '-1' }],
    ['price too many decimals', { price: '1.1234567' }], ['price as float exponent', { price: '1e5' }],
    ['currency not allowed', { currency: 'GBP' }], ['per not 1/100/1000', { per: 7 }],
    ['bad date', { effectiveDate: '2027-02-30' }], ['date format', { effectiveDate: '01/01/2027' }],
    ['reason missing', { reason: '' }], ['reason too short', { reason: 'up' }], ['reason too long', { reason: 'x'.repeat(501) }],
    ['item not numeric', { itemId: '1; DROP TABLE' }],
  ])('rejects %s', (_, change) => { expect(submissionSchema.safeParse({ ...ok, ...change }).success).toBe(false) })
  it('keeps prices exact as text (no floating point)', () => { expect(submissionSchema.parse({ ...ok, price: '0.1' }).price).toBe('0.1') })
  it('decision rules: approve needs the reason checked, reject needs a note', () => {
    expect(decisionSchema.safeParse({ decision: 'approve' }).success).toBe(false)
    expect(decisionSchema.safeParse({ decision: 'approve', reasonChecked: true }).success).toBe(true)
    expect(decisionSchema.safeParse({ decision: 'reject', note: '' }).success).toBe(false)
    expect(decisionSchema.safeParse({ decision: 'reject', note: 'needs a quote' }).success).toBe(true)
  })
  it('password and account rules (PR-6)', () => {
    expect(passwordSchema.safeParse('short1').success).toBe(false)
    expect(passwordSchema.safeParse('onlyletterslong').success).toBe(false)
    expect(passwordSchema.safeParse('Letters-and-123').success).toBe(true)
    expect(newUserSchema.safeParse({ email: 'a@b.test', name: 'Ab', role: 'supplier', password: 'Letters-and-123' }).success).toBe(false)
    expect(newUserSchema.safeParse({ email: 'a@b.test', name: 'Ab', role: 'procurement', supplierId: '100007', password: 'Letters-and-123' }).success).toBe(false)
  })
  it('dates are Malaysia calendar dates', () => {
    expect(todayMY(new Date('2026-12-31T16:30:00Z'))).toBe('2027-01-01')   // 00:30 in Kuala Lumpur
    expect(isIsoDate('2026-02-29')).toBe(false)
  })
})
