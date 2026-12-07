import { userCount } from '../../lib/auth.ts'
import { readSettings } from '../../lib/firstrun.ts'

export default defineEventHandler(() => {
  const file = process.env.NUXT_FIRST_RUN_FILE
  const s = file ? readSettings(file) : {}
  return { installed: !!file, needed: !!file && userCount(useDb()) === 0, model: s.NUXT_LLM_MODEL || '', provider: s.NUXT_LLM_PROVIDER || 'openai' }
})
