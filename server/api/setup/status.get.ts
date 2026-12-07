import { userCount } from '../../lib/auth.ts'

export default defineEventHandler(() => ({ needsSetup: userCount(useDb()) === 0, setupEnabled: !!useRuntimeConfig().setupToken }))
