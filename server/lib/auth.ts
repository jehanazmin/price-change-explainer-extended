// PR-6 accounts: argon2id password hashes, sessions stored as SHA-256 of a random token, failed logins
// counted and the account locked for 15 minutes after 5 failures, every login recorded in the audit trail.
import { createHash, randomBytes } from 'node:crypto'
import { hash, verify } from '@node-rs/argon2'
import { z } from 'zod'
import type { DB } from './db.ts'
import { audit } from './audit.ts'

export type Role = 'supplier' | 'item_manager' | 'procurement' | 'admin'
export const ROLES: Role[] = ['supplier', 'item_manager', 'procurement', 'admin']
export interface User { id: number, email: string, name: string, role: Role, supplierId: string | null, mustChangePassword: boolean }

export const MAX_FAILED = 5
export const LOCK_MINUTES = 15
export const SESSION_HOURS = 8

export const passwordSchema = z.string().min(12, 'Password must be at least 12 characters').max(200)
  .refine(p => /[A-Za-z]/.test(p) && /\d/.test(p), 'Password must contain letters and numbers')

export const hashPassword = (p: string) => hash(p, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 })

let dummyHash: Promise<string> | null = null
const tokenHash = (t: string) => createHash('sha256').update(t).digest('hex')

function toUser(r: any): User {
  return { id: r.id, email: r.email, name: r.name, role: r.role, supplierId: r.supplier_id, mustChangePassword: !!r.must_change_password }
}

export class AuthError extends Error {
  status: number
  constructor(message: string, status = 401) { super(message); this.status = status }
}

export async function login(db: DB, email: string, password: string, requestId?: string): Promise<{ user: User, token: string, expiresAt: string }> {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim()) as any
  const generic = new AuthError('Email or password is wrong, or the account is locked or disabled.')
  if (!row) {
    dummyHash ??= hashPassword('not-a-real-password-1')
    await verify(await dummyHash, password).catch(() => false)   // same work for unknown emails (no user enumeration by timing)
    audit(db, { actorEmail: email.slice(0, 100), action: 'login.failed', reason: 'unknown email', requestId })
    throw generic
  }
  const now = new Date()
  if (row.disabled) {
    audit(db, { actorId: row.id, actorEmail: row.email, action: 'login.failed', reason: 'account disabled', requestId })
    throw generic
  }
  if (row.locked_until && new Date(row.locked_until) > now) {
    audit(db, { actorId: row.id, actorEmail: row.email, action: 'login.failed', reason: 'account locked', requestId })
    throw generic
  }
  const ok = await verify(row.password_hash, password).catch(() => false)
  if (!ok) {
    const failed = (row.locked_until && new Date(row.locked_until) <= now ? 0 : row.failed_logins) + 1
    const lock = failed >= MAX_FAILED ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(failed, lock, row.id)
    audit(db, { actorId: row.id, actorEmail: row.email, action: 'login.failed', reason: `wrong password (${failed}/${MAX_FAILED})`, requestId })
    if (lock) audit(db, { actorId: row.id, actorEmail: row.email, action: 'account.locked', entity: 'user', entityId: row.id, newValue: { locked_until: lock }, requestId })
    throw generic
  }
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(row.id)
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now.getTime() + SESSION_HOURS * 3600_000).toISOString()
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(tokenHash(token), row.id, now.toISOString(), expiresAt)
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString())
  audit(db, { actorId: row.id, actorEmail: row.email, action: 'login.ok', requestId })
  return { user: toUser(row), token, expiresAt }
}

export function userForToken(db: DB, token: string | undefined): User | null {
  if (!token || token.length > 100) return null
  const r = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`).get(tokenHash(token), new Date().toISOString()) as any
  return r ? toUser(r) : null
}

export function logout(db: DB, token: string | undefined, user: User | null, requestId?: string) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token))
  if (user) audit(db, { actorId: user.id, actorEmail: user.email, action: 'logout', requestId })
}

export const newUserSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  name: z.string().trim().min(2).max(100),
  role: z.enum(['supplier', 'item_manager', 'procurement', 'admin']),
  supplierId: z.string().trim().max(50).optional().nullable(),
  password: passwordSchema,
}).refine(u => (u.role === 'supplier') === !!u.supplierId, { message: 'A supplier account needs a supplier; other roles must not have one', path: ['supplierId'] })

export async function createUser(db: DB, actor: User | null, input: z.infer<typeof newUserSchema>, requestId?: string): Promise<User> {
  const u = newUserSchema.parse(input)
  if (u.supplierId && !db.prepare('SELECT 1 FROM suppliers WHERE id = ?').get(u.supplierId)) throw new AuthError('Unknown supplier', 400)
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(u.email)) throw new AuthError('An account with this email already exists', 409)
  const ph = await hashPassword(u.password)
  const id = Number(db.prepare(`INSERT INTO users (email, name, role, supplier_id, password_hash, created_at, created_by, must_change_password)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(u.email, u.name, u.role, u.supplierId || null, ph, new Date().toISOString(), actor?.id ?? null, actor ? 1 : 0).lastInsertRowid)
  audit(db, { actorId: actor?.id, actorEmail: actor?.email || 'setup', action: 'user.create', entity: 'user', entityId: id,
    newValue: { email: u.email, name: u.name, role: u.role, supplierId: u.supplierId || null }, requestId })
  return toUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id))
}

export function setDisabled(db: DB, actor: User, userId: number, disabled: boolean, requestId?: string) {
  if (actor.id === userId && disabled) throw new AuthError('You cannot disable your own account', 400)
  const r = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as any
  if (!r) throw new AuthError('No such user', 404)
  db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(disabled ? 1 : 0, userId)
  if (disabled) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
  audit(db, { actorId: actor.id, actorEmail: actor.email, action: disabled ? 'user.disable' : 'user.enable', entity: 'user', entityId: userId,
    oldValue: { disabled: !!r.disabled }, newValue: { disabled }, requestId })
}

export function unlock(db: DB, actor: User, userId: number, requestId?: string) {
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(userId)
  audit(db, { actorId: actor.id, actorEmail: actor.email, action: 'user.unlock', entity: 'user', entityId: userId, requestId })
}

export async function resetPassword(db: DB, actor: User, userId: number, newPassword: string, requestId?: string) {
  passwordSchema.parse(newPassword)
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, failed_logins = 0, locked_until = NULL WHERE id = ?').run(await hashPassword(newPassword), userId)
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
  audit(db, { actorId: actor.id, actorEmail: actor.email, action: 'user.password_reset', entity: 'user', entityId: userId, requestId })
}

export async function changeOwnPassword(db: DB, user: User, current: string, next: string, requestId?: string) {
  passwordSchema.parse(next)
  const r = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as any
  if (!(await verify(r.password_hash, current).catch(() => false))) throw new AuthError('Current password is wrong', 400)
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(await hashPassword(next), user.id)
  audit(db, { actorId: user.id, actorEmail: user.email, action: 'user.password_change', entity: 'user', entityId: user.id, requestId })
}

export const userCount = (db: DB) => (db.prepare('SELECT count(*) n FROM users').get() as any).n as number
