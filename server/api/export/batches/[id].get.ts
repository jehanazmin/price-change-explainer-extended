export default defineEventHandler((event) => {
  requireUser(event, ['item_manager', 'admin'])
  const b = useDb().prepare('SELECT file_name, content FROM export_batches WHERE id = ?').get(Number(getRouterParam(event, 'id'))) as any
  if (!b) throw createError({ statusCode: 404, statusMessage: 'No such export' })
  setResponseHeaders(event, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${b.file_name}"` })
  return b.content
})
