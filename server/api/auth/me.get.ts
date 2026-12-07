export default defineEventHandler((event) => {
  const user = currentUser(event)
  if (!user) return { user: null }
  const supplier = user.supplierId ? useDb().prepare('SELECT id, name FROM suppliers WHERE id = ?').get(user.supplierId) : null
  return { user, supplier }
})
