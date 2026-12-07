import type { H3Event } from 'h3'
import { timingSafeEqual } from 'node:crypto'
import { userCount } from '../lib/auth.ts'

/** First-run endpoints: installed mode, local request, no account yet, correct one-time token. */
export function requireFirstRun(event: H3Event, token: string) {
  const file = process.env.NUXT_FIRST_RUN_FILE
  const ip = event.node.req.socket.remoteAddress || ''
  if (!file || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip)) throw createError({ statusCode: 403, statusMessage: 'Not available' })
  if (userCount(useDb()) > 0) throw createError({ statusCode: 403, statusMessage: 'First-run setup is already complete' })
  const expected = String(useRuntimeConfig().setupToken || '')
  const a = Buffer.from(String(token || '')), b = Buffer.from(expected)
  if (!expected || a.length !== b.length || !timingSafeEqual(a, b)) throw createError({ statusCode: 403, statusMessage: 'Open the program from its shortcut' })
  return file
}
