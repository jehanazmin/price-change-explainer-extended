import { createSubmission } from '../../lib/submissions.ts'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['supplier'])
  try { return { submission: createSubmission(useDb(), user, await readBody(event), event.context.requestId) } }
  catch (e) { toHttpError(e) }
})
