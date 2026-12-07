// Installed mode: an administrator replaces a revoked or expired AI key. Tested before it is saved.
import { z } from 'zod'
import { testKey, writeSettings } from '../../lib/firstrun.ts'
import { audit } from '../../lib/audit.ts'

const schema = z.object({ provider: z.enum(['openai', 'anthropic']), model: z.string().min(1).max(100), apiKey: z.string().min(1).max(300), baseUrl: z.string().max(300).optional().default('') })
export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin'])
  const file = process.env.NUXT_FIRST_RUN_FILE
  if (!file) throw createError({ statusCode: 400, statusMessage: 'In a server deployment, change NUXT_LLM_API_KEY in the environment and restart (see the runbook).' })
  const b = schema.parse(await readBody(event))
  const t = await testKey(b.provider, b.apiKey, b.model, b.baseUrl)
  if (!t.ok) throw createError({ statusCode: 400, statusMessage: 'Key test failed: ' + t.message })
  writeSettings(file, { NUXT_LLM_PROVIDER: b.provider, NUXT_LLM_MODEL: b.model, NUXT_LLM_API_KEY: b.apiKey, NUXT_LLM_BASE_URL: b.baseUrl })
  audit(useDb(), { actorId: admin.id, actorEmail: admin.email, action: 'settings.ai_key_changed', newValue: { provider: b.provider, model: b.model }, requestId: event.context.requestId })
  setTimeout(() => process.exit(3), 800)
  return { ok: true }
})
