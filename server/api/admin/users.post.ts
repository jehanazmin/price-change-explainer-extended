import { createUser, AuthError } from '../../lib/auth.ts'

export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin'])
  try { return { user: await createUser(useDb(), admin, await readBody(event), event.context.requestId) } }
  catch (e: any) {
    if (e instanceof AuthError) throw createError({ statusCode: e.status, statusMessage: e.message })
    toHttpError(e)
  }
})
