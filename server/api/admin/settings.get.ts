// Installed mode: show the AI settings (key masked: last 4 characters only).
import { readSettings } from '../../lib/firstrun.ts'

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  const file = process.env.NUXT_FIRST_RUN_FILE
  const cfg = useRuntimeConfig()
  const key = String(cfg.llmApiKey || '')
  const s = file ? readSettings(file) : {}
  return { installed: !!file, provider: cfg.llmProvider, model: cfg.llmModel, keyHint: key ? '****' + key.slice(-4) : '', exportDir: s.NUXT_LEGACY_EXPORT_DIR || cfg.legacyExportDir, companyDir: s.NUXT_LEGACY_COMPANY_DIR || cfg.legacyCompanyDir }
})
