import { z } from 'zod'
import { compareProduct } from '../../../lib/compare.ts'
import { explainProduct } from '../../../lib/ai.ts'
import { isIsoDate, todayMY } from '../../../lib/time.ts'

const schema = z.object({ asOf: z.string().refine(isIsoDate).optional(), includePending: z.boolean().optional() })
export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['procurement'])
  try {
    const b = schema.parse(await readBody(event) || {})
    const c = compareProduct(useDb(), String(getRouterParam(event, 'id')).slice(0, 20), b.asOf || todayMY(), { includePending: !!b.includePending })
    return { comparison: c, answer: await explainProduct(useDb(), aiConfig(), c, user.id, event.context.requestId) }
  }
  catch (e) { toHttpError(e) }
})
