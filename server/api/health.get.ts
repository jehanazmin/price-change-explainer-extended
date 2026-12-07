// PR-2: state of the app and its database. No secrets, no personal data.
import { healthCheck } from '../lib/db.ts'

export default defineEventHandler((event) => {
  const db = healthCheck(useDb())
  const last = db.ok ? useDb().prepare(`SELECT status, finished_at FROM import_runs ORDER BY id DESC LIMIT 1`).get() as any : null
  const ok = db.ok
  setResponseStatus(event, ok ? 200 : 503)
  return { status: ok ? 'ok' : 'error', time: new Date().toISOString(), uptimeSeconds: Math.round(process.uptime()),
    database: db.ok ? { status: 'ok', migrations: db.migrations } : { status: 'error' },
    lastImport: last ? { status: last.status, at: last.finished_at } : null,
    ai: useRuntimeConfig().llmApiKey ? 'configured' : 'not configured' }
})
