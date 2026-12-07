import { supplierItems } from '../../lib/submissions.ts'

// PR-7: the supplier comes from the session; there is no supplier id parameter to tamper with.
export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier'])
  return { items: supplierItems(useDb(), user.supplierId!) }
})
