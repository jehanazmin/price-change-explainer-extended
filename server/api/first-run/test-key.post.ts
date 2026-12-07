import { z } from 'zod'
import { testKey } from '../../lib/firstrun.ts'

const schema = z.object({ token: z.string().max(200), provider: z.enum(['openai', 'anthropic']), model: z.string().min(1).max(100), apiKey: z.string().max(300), baseUrl: z.string().max(300).optional().default('') })
export default defineEventHandler(async (event) => {
  const b = schema.parse(await readBody(event))
  requireFirstRun(event, b.token)
  return testKey(b.provider, b.apiKey, b.model, b.baseUrl)
})
