export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  return { suppliers: useDb().prepare('SELECT id, name, country, currency, known_in_sap FROM suppliers ORDER BY known_in_sap DESC, name').all() }
})
