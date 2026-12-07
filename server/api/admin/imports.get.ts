export default defineEventHandler((event) => {
  requireUser(event, ['admin', 'item_manager'])
  const db = useDb()
  const runs = db.prepare('SELECT id, started_at, finished_at, status, counts, recost_check, sap_costing_date, error FROM import_runs ORDER BY id DESC LIMIT 10').all() as any[]
  const last = runs.find(r => r.status === 'ok')
  const issues = last ? db.prepare('SELECT kind, ref, message FROM import_issues WHERE run_id = ? ORDER BY kind, id').all(last.id) : []
  return { runs: runs.map(r => ({ ...r, counts: JSON.parse(r.counts || '{}'), recost_check: r.recost_check ? JSON.parse(r.recost_check) : null })), issues }
})
