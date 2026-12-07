// Load the signed-in user from the session cookie. Routes decide what the user may do (requireUser).
import { userForToken } from '../lib/auth.ts'

export default defineEventHandler((event) => {
  if (!event.path?.startsWith('/api/')) return
  const user = userForToken(useDb(), getCookie(event, SESSION_COOKIE))
  if (user) event.context.user = user
})
