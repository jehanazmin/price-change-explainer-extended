import { verifyAudit } from '../../lib/audit.ts'

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  const q = getQuery(event)
  const action = typeof q.action === 'string' ? q.action.slice(0, 40) : ''
  const db = useDb()
  const rows = db.prepare(`SELECT id, at, actor_email, action, entity, entity_id, old_value, new_value, reason, request_id FROM audit_log
    ${action ? 'WHERE action LIKE ?' : ''} ORDER BY id DESC LIMIT 300`).all(...(action ? [action + '%'] : []))
  return { rows, integrity: verifyAudit(db) }
})
