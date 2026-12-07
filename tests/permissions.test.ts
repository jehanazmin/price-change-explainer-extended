import { describe, expect, it } from 'vitest'
import { createSubmission, decide, exportForSap, listSubmissions, supplierItems } from '../server/lib/submissions.ts'
import { login, setDisabled, userForToken, MAX_FAILED } from '../server/lib/auth.ts'
import { audit, verifyAudit } from '../server/lib/audit.ts'
import { freshDb, future, users } from './helpers.ts'

const sub = (itemId = '100009') => ({ itemId, price: '14.50', currency: 'MYR', per: 1, effectiveDate: future(10), reason: 'Stainless steel price up 8 percent' })

describe('role permissions (PR-7)', () => {
  it('a supplier sees and changes only its own items and submissions', async () => {
    const db = freshDb(); const u = await users(db)
    createSubmission(db, u.kilat!, sub())
    expect(listSubmissions(db, u.harmoni!).length).toBe(0)
    expect(listSubmissions(db, u.kilat!).length).toBe(1)
    expect(supplierItems(db, u.kilat!.supplierId!).every(i => i.current)).toBe(true)
    const notKilat = supplierItems(db, u.harmoni!.supplierId!).map(i => i.id).find(id => !supplierItems(db, '100007').some(k => k.id === id))!
    expect(() => createSubmission(db, u.kilat!, sub(notKilat))).toThrow(/items you supply/)
  })
  it('only suppliers submit; only item managers decide and export', async () => {
    const db = freshDb(); const u = await users(db)
    for (const who of ['manager', 'proc', 'admin']) expect(() => createSubmission(db, u[who]!, sub())).toThrow(/Only supplier/)
    const s = createSubmission(db, u.kilat!, sub())!
    for (const who of ['kilat', 'proc', 'admin']) expect(() => decide(db, u[who]!, s.id, { decision: 'approve', reasonChecked: true })).toThrow(/Only item managers/)
    for (const who of ['kilat', 'proc', 'admin']) expect(() => exportForSap(db, u[who]!)).toThrow(/Only item managers/)
  })
  it('locks the account after 5 wrong passwords, even with the right one', async () => {
    const db = freshDb(); const u = await users(db)
    for (let i = 0; i < MAX_FAILED; i++) await expect(login(db, 'proc@t.test', 'wrong-password-1')).rejects.toThrow()
    await expect(login(db, 'proc@t.test', 'Temp-pass-2026x')).rejects.toThrow()
    expect(db.prepare("SELECT count(*) n FROM audit_log WHERE action = 'account.locked'").get()).toEqual({ n: 1 })
    void u
  })
  it('a disabled account cannot sign in and loses its sessions', async () => {
    const db = freshDb(); const u = await users(db)
    const { token } = await login(db, 'kilat@t.test', 'Temp-pass-2026x')
    expect(userForToken(db, token)?.id).toBe(u.kilat!.id)
    setDisabled(db, u.admin!, u.kilat!.id, true)
    expect(userForToken(db, token)).toBeNull()
    await expect(login(db, 'kilat@t.test', 'Temp-pass-2026x')).rejects.toThrow()
  })
  it('the audit trail cannot be edited or deleted, and tampering is detected', async () => {
    const db = freshDb(); await users(db)
    audit(db, { action: 'test' })
    expect(() => db.prepare("UPDATE audit_log SET action = 'x'").run()).toThrow(/append-only/)
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrow(/append-only/)
    expect(verifyAudit(db).ok).toBe(true)
    db.exec('DROP TRIGGER audit_no_update')                        // an attacker with file access...
    db.prepare("UPDATE audit_log SET reason = 'changed' WHERE id = 2").run()
    expect(verifyAudit(db).ok).toBe(false)                         // ...is caught by the hash chain
  })
})
