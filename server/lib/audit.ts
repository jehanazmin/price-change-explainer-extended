// Append-only audit trail. The database refuses UPDATE and DELETE on audit_log (triggers in 001_init.sql),
// and each row carries a SHA-256 hash chained to the previous row, so an edit made outside the
// application (e.g. with a SQLite tool) is detectable with verifyAudit().
import { createHash } from 'node:crypto'
import type { DB } from './db.ts'

export interface AuditEntry {
  actorId?: number | null
  actorEmail?: string | null
  action: string
  entity?: string | null
  entityId?: string | number | null
  oldValue?: unknown
  newValue?: unknown
  reason?: string | null
  requestId?: string | null
}

const GENESIS = '0'.repeat(64)

function rowHash(prev: string, r: Record<string, unknown>): string {
  const body = JSON.stringify([r.at, r.actor_id, r.actor_email, r.action, r.entity, r.entity_id, r.old_value, r.new_value, r.reason, r.request_id])
  return createHash('sha256').update(prev + body).digest('hex')
}

export function audit(db: DB, e: AuditEntry): void {
  const last = db.prepare('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1').get() as { hash: string } | undefined
  const prev = last?.hash || GENESIS
  const row = {
    at: new Date().toISOString(),
    actor_id: e.actorId ?? null,
    actor_email: e.actorEmail ?? null,
    action: e.action,
    entity: e.entity ?? null,
    entity_id: e.entityId == null ? null : String(e.entityId),
    old_value: e.oldValue === undefined ? null : JSON.stringify(e.oldValue),
    new_value: e.newValue === undefined ? null : JSON.stringify(e.newValue),
    reason: e.reason ?? null,
    request_id: e.requestId ?? null,
  }
  db.prepare(`INSERT INTO audit_log (at, actor_id, actor_email, action, entity, entity_id, old_value, new_value, reason, request_id, prev_hash, hash)
    VALUES (@at, @actor_id, @actor_email, @action, @entity, @entity_id, @old_value, @new_value, @reason, @request_id, @prev_hash, @hash)`)
    .run({ ...row, prev_hash: prev, hash: rowHash(prev, row) })
}

export function verifyAudit(db: DB): { ok: boolean, rows: number, brokenAt?: number } {
  let prev = GENESIS
  const rows = db.prepare('SELECT * FROM audit_log ORDER BY id').all() as any[]
  for (const r of rows) {
    if (r.prev_hash !== prev || rowHash(prev, r) !== r.hash) return { ok: false, rows: rows.length, brokenAt: r.id }
    prev = r.hash
  }
  return { ok: true, rows: rows.length }
}
