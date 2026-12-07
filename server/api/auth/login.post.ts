import { z } from 'zod'
import { login, SESSION_HOURS, AuthError } from '../../lib/auth.ts'

const schema = z.object({ email: z.string().trim().max(200), password: z.string().min(1).max(200) })
const perIp = new Map<string, number[]>()

export default defineEventHandler(async (event) => {
  const ip = event.node.req.socket.remoteAddress || ''
  const now = Date.now()
  const list = (perIp.get(ip) || []).filter(t => now - t < 60_000)
  if (list.length >= 10) throw createError({ statusCode: 429, statusMessage: 'Too many sign-in attempts. Wait a minute.' })
  list.push(now); perIp.set(ip, list)
  try {
    const body = schema.parse(await readBody(event))
    const r = await login(useDb(), body.email, body.password, event.context.requestId)
    setCookie(event, SESSION_COOKIE, r.token, sessionCookieOptions(SESSION_HOURS * 3600))
    return { user: r.user }
  }
  catch (e: any) {
    if (e instanceof AuthError) throw createError({ statusCode: e.status, statusMessage: e.message })
    toHttpError(e)
  }
})
