import { z } from 'zod'
import { checkFolder } from '../../lib/firstrun.ts'

const schema = z.object({ token: z.string().max(200), path: z.string().max(500), kind: z.enum(['exports', 'company']) })
export default defineEventHandler(async (event) => {
  const b = schema.parse(await readBody(event))
  requireFirstRun(event, b.token)
  return checkFolder(b.path, b.kind)
})
