// Saves the settings, imports the legacy data, creates the first administrator, then asks the launcher to
// restart the server (exit code 3) so the new settings are loaded.
import { join } from 'node:path'
import { z } from 'zod'
import { createUser, AuthError } from '../../lib/auth.ts'
import { checkFolder, testKey, writeSettings } from '../../lib/firstrun.ts'
import { runImport } from '../../lib/importer.ts'
import { log } from '../../lib/log.ts'

const schema = z.object({
  token: z.string().max(200), provider: z.enum(['openai', 'anthropic']), model: z.string().min(1).max(100), apiKey: z.string().min(1).max(300),
  baseUrl: z.string().max(300).optional().default(''), useSample: z.boolean(), exportDir: z.string().max(500).optional().default(''),
  companyDir: z.string().max(500).optional().default(''), admin: z.object({ name: z.string(), email: z.string(), password: z.string() }),
})
export default defineEventHandler(async (event) => {
  const b = schema.parse(await readBody(event))
  const file = requireFirstRun(event, b.token)
  const key = await testKey(b.provider, b.apiKey, b.model, b.baseUrl)
  if (!key.ok) throw createError({ statusCode: 400, statusMessage: 'Key test failed: ' + key.message })
  const sample = join(process.env.NUXT_APP_DIR || process.cwd(), 'sample_data')
  const exp = b.useSample ? join(sample, 'exports') : b.exportDir
  const comp = b.useSample ? join(sample, 'company_files') : b.companyDir
  for (const [p, k] of [[exp, 'exports'], [comp, 'company']] as const) {
    const c = checkFolder(p, k)
    if (!c.ok) throw createError({ statusCode: 400, statusMessage: c.message })
  }
  const imp = runImport(useDb(), exp, comp, { email: 'first-run' })
  if (imp.status !== 'ok') throw createError({ statusCode: 400, statusMessage: 'Import failed: ' + imp.error })
  try { await createUser(useDb(), null, { ...b.admin, role: 'admin', supplierId: null }, event.context.requestId) }
  catch (e: any) {
    if (e instanceof AuthError) throw createError({ statusCode: e.status, statusMessage: e.message })
    toHttpError(e)
  }
  writeSettings(file, { NUXT_LLM_PROVIDER: b.provider, NUXT_LLM_MODEL: b.model, NUXT_LLM_API_KEY: b.apiKey, NUXT_LLM_BASE_URL: b.baseUrl,
    USE_SAMPLE_DATA: b.useSample ? 'true' : 'false', NUXT_LEGACY_EXPORT_DIR: exp, NUXT_LEGACY_COMPANY_DIR: comp, NUXT_SETUP_TOKEN: null })
  log('info', 'first-run.complete', { sample: b.useSample, import: imp.runId })
  setTimeout(() => process.exit(3), 800)        // launcher restarts the server with the saved settings
  return { ok: true, recost: imp.recost }
})
