import { listSubmissions } from '../../lib/submissions.ts'

export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier', 'item_manager', 'procurement', 'admin'])
  const q = getQuery(event)
  try { return { submissions: listSubmissions(useDb(), user, { status: typeof q.status === 'string' ? q.status : undefined }) } }
  catch (e) { toHttpError(e) }
})
