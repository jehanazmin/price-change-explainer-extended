import { exportForSap } from '../../lib/submissions.ts'

export default defineEventHandler((event) => {
  const user = requireUser(event, ['item_manager'])
  try { return exportForSap(useDb(), user, event.context.requestId) }
  catch (e) { toHttpError(e) }
})
