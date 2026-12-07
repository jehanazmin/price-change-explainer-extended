import { z } from 'zod'
import { changeOwnPassword, AuthError } from '../../lib/auth.ts'

const schema = z.object({ current: z.string().min(1).max(200), next: z.string().max(200) })
export default defineEventHandler(async (event) => {
  const user = requireUser(event)
  try {
    const b = schema.parse(await readBody(event))
    await changeOwnPassword(useDb(), user, b.current, b.next, event.context.requestId)
    return { ok: true }
  }
  catch (e: any) {
    if (e instanceof AuthError) throw createError({ statusCode: e.status, statusMessage: e.message })
    toHttpError(e)
  }
})
