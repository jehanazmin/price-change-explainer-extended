// Simulated email: notifications written to the outbox, shown on the page.
export default defineEventHandler((event) => {
  const user = requireUser(event)
  return { notifications: useDb().prepare(`SELECT id, at, subject, body FROM outbox WHERE user_id = ? OR role = ? ORDER BY id DESC LIMIT 20`).all(user.id, user.role) }
})
