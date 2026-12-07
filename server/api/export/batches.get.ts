export default defineEventHandler((event) => {
  requireUser(event, ['item_manager', 'admin'])
  return { batches: useDb().prepare(`SELECT b.id, b.created_at, b.file_name, b.rows, u.email AS created_by FROM export_batches b JOIN users u ON u.id = b.created_by ORDER BY b.id DESC LIMIT 50`).all() }
})
