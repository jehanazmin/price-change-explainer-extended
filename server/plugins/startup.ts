// Start-up and shutdown (PR-2): check settings, open the database (runs migrations), close it cleanly on stop.
import { log } from '../lib/log.ts'
import { userCount } from '../lib/auth.ts'

export default defineNitroPlugin((nitroApp) => {
  const cfg = useRuntimeConfig()
  const production = process.env.NODE_ENV === 'production'
  if (production && String(cfg.sessionSecret || '').length < 32) {
    log('error', 'startup.refused', { reason: 'NUXT_SESSION_SECRET must be set to a random value of at least 32 characters' })
    process.exit(1)
  }
  if (production && cfg.setupToken && String(cfg.setupToken).length < 16) {
    log('error', 'startup.refused', { reason: 'NUXT_SETUP_TOKEN must be at least 16 characters' })
    process.exit(1)
  }
  const db = useDb()
  const users = userCount(db)
  log('info', 'startup', { node: process.version, db: 'ok', users, cookieSecure: !!cfg.cookieSecure, ai: cfg.llmApiKey ? `${cfg.llmProvider}:${cfg.llmModel}` : 'not configured' })
  if (users === 0) log('warn', 'setup.required', { hint: 'No accounts yet. Create the first administrator: open /setup with NUXT_SETUP_TOKEN, or run `npm run create-admin`.' })
  nitroApp.hooks.hook('error', (error: any, ctx: any) => {
    if ((error?.statusCode || 500) < 500) return
    log('error', 'request.error', { requestId: ctx?.event?.context?.requestId, path: ctx?.event?.path?.split('?')[0], error: String(error?.message || error).slice(0, 300) })
  })
  nitroApp.hooks.hook('render:response', (response) => { delete (response.headers as any)['x-powered-by'] })
  nitroApp.hooks.hook('close', () => {
    closeDb()
    log('info', 'shutdown', { db: 'closed' })
  })
})
