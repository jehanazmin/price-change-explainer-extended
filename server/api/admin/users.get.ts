export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  return { users: useDb().prepare(`SELECT u.id, u.email, u.name, u.role, u.supplier_id, s.name AS supplier_name, u.disabled, u.failed_logins, u.locked_until, u.created_at
    FROM users u LEFT JOIN suppliers s ON s.id = u.supplier_id ORDER BY u.role, u.email`).all() }
})
