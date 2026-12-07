// Every request: request id, structured access log, security headers (PR-11), request size limit (PR-10),
// same-origin check for changes (CSRF), API rate limit per client (PR-11).
import { randomUUID } from 'node:crypto'
import { log } from '../lib/log.ts'

const MAX_BODY = 32 * 1024
const hits = new Map<string, number[]>()

export default defineEventHandler((event) => {
  const start = Date.now()
  const id = (getRequestHeader(event, 'x-request-id') || '').replace(/[^\w-]/g, '').slice(0, 64) || randomUUID()
  event.context.requestId = id
  event.node.res.removeHeader('x-powered-by')
  setResponseHeaders(event, {
    'X-Request-Id': id,
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  })
  if (useRuntimeConfig().cookieSecure) setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000')
  const path = event.path || ''
  const method = event.method
  event.node.res.on('finish', () => {
    if (path.startsWith('/_nuxt/') || path === '/api/health') return
    log('info', 'request', { requestId: id, method, path: path.split('?')[0], status: event.node.res.statusCode, ms: Date.now() - start, user: event.context.user?.id })
  })
  if (!path.startsWith('/api/')) return
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const len = Number(getRequestHeader(event, 'content-length') || 0)
  if (len > MAX_BODY) throw createError({ statusCode: 413, statusMessage: 'Request too large' })
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const origin = getRequestHeader(event, 'origin')
    const host = getRequestHeader(event, 'x-forwarded-host') || getRequestHeader(event, 'host')
    if (origin && host && new URL(origin).host !== host) throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused' })
    const ct = getRequestHeader(event, 'content-type') || ''
    if (len > 0 && !ct.includes('application/json')) throw createError({ statusCode: 415, statusMessage: 'Send JSON' })
  }
  if (path === '/api/health') return
  const cfg = useRuntimeConfig()
  const ip = cfg.trustProxy ? (getRequestHeader(event, 'x-forwarded-for') || '').split(',')[0]!.trim() : (event.node.req.socket.remoteAddress || '')
  const now = Date.now()
  const list = (hits.get(ip) || []).filter(t => now - t < 60_000)
  list.push(now)
  hits.set(ip, list)
  if (hits.size > 10_000) hits.clear()
  if (list.length > Number(cfg.rateLimitPerMinute)) {
    setResponseHeader(event, 'Retry-After', 60)
    throw createError({ statusCode: 429, statusMessage: 'Too many requests, please wait a minute' })
  }
})
