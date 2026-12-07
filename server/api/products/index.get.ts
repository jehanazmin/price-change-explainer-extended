export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  return { products: useDb().prepare(`SELECT p.id, p.description, p.sap_total, p.sap_costing_date, (o.product_id IS NOT NULL) AS has_old
    FROM products p LEFT JOIN old_boms o ON o.product_id = p.id WHERE p.sap_total IS NOT NULL ORDER BY p.id`).all() }
})
