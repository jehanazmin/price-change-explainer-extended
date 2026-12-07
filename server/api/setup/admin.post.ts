// First administrator. Only works while there are NO accounts, and only with the one-time setup token
// (NUXT_SETUP_TOKEN, set by the operator or by the Windows launcher). No default password exists.
import { timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { createUser, userCount, AuthError } from '../../lib/auth.ts'

const schema = z.object({ token: z.string().max(200), name: z.string(), email: z.string(), password: z.string() })
export default defineEventHandler(async (event) => {
  const db = useDb()
  const expected = String(useRuntimeConfig().setupToken || '')
  if (userCount(db) > 0 || !expected) throw createError({ statusCode: 403, statusMessage: 'Setup is closed' })
  try {
    const b = schema.parse(await readBody(event))
    const a = Buffer.from(b.token), e = Buffer.from(expected)
    if (a.length !== e.length || !timingSafeEqual(a, e)) throw createError({ statusCode: 403, statusMessage: 'Wrong setup token' })
    const user = await createUser(db, null, { email: b.email, name: b.name, role: 'admin', password: b.password, supplierId: null }, event.context.requestId)
    return { ok: true, user }
  }
  catch (e: any) {
    if (e instanceof AuthError) throw createError({ statusCode: e.status, statusMessage: e.message })
    toHttpError(e)
  }
})
