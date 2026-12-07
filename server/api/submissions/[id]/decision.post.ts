import { decide } from '../../../lib/submissions.ts'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['item_manager'])
  const id = Number(getRouterParam(event, 'id'))
  if (!Number.isInteger(id) || id < 1) throw createError({ statusCode: 400, statusMessage: 'Bad submission id' })
  try { return { submission: decide(useDb(), user, id, await readBody(event), event.context.requestId) } }
  catch (e) { toHttpError(e) }
})
