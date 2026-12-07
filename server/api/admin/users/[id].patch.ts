import { z } from 'zod'
import { resetPassword, setDisabled, unlock, AuthError } from '../../../lib/auth.ts'

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('disable') }), z.object({ action: z.literal('enable') }),
  z.object({ action: z.literal('unlock') }), z.object({ action: z.literal('reset_password'), password: z.string().max(200) }),
])
export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin'])
  const id = Number(getRouterParam(event, 'id'))
  try {
    const b = schema.parse(await readBody(event))
    const db = useDb()
    if (b.action === 'disable' || b.action === 'enable') setDisabled(db, admin, id, b.action === 'disable', event.context.requestId)
    else if (b.action === 'unlock') unlock(db, admin, id, event.context.requestId)
    else await resetPassword(db, admin, id, b.password, event.context.requestId)
    return { ok: true }
  }
  catch (e: any) {
    if (e instanceof AuthError) throw createError({ statusCode: e.status, statusMessage: e.message })
    toHttpError(e)
  }
})
