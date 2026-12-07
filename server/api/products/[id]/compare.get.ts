import { z } from 'zod'
import { compareProduct } from '../../../lib/compare.ts'
import { isIsoDate, todayMY } from '../../../lib/time.ts'

const q = z.object({ asOf: z.string().refine(isIsoDate).optional(), pending: z.enum(['0', '1']).optional() })
export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  try {
    const p = q.parse(getQuery(event))
    return compareProduct(useDb(), String(getRouterParam(event, 'id')).slice(0, 20), p.asOf || todayMY(), { includePending: p.pending === '1' })
  }
  catch (e) { toHttpError(e) }
})
