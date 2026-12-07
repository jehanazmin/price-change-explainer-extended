import { logout } from '../../lib/auth.ts'

export default defineEventHandler((event) => {
  logout(useDb(), getCookie(event, SESSION_COOKIE), currentUser(event), event.context.requestId)
  deleteCookie(event, SESSION_COOKIE, sessionCookieOptions(0))
  return { ok: true }
})
