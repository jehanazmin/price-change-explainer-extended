import { runImport } from '../../lib/importer.ts'

export default defineEventHandler((event) => {
  const admin = requireUser(event, ['admin'])
  const cfg = useRuntimeConfig()
  if (!cfg.legacyExportDir || !cfg.legacyCompanyDir) throw createError({ statusCode: 400, statusMessage: 'Set NUXT_LEGACY_EXPORT_DIR and NUXT_LEGACY_COMPANY_DIR first' })
  return runImport(useDb(), String(cfg.legacyExportDir), String(cfg.legacyCompanyDir), admin)
})
