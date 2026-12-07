// Page guard (convenience only - the server checks every API call itself).
const OPEN = ['/login', '/setup', '/first-run']
const ROLE_PREFIX: Record<string, string[]> = { '/supplier': ['supplier'], '/manager': ['item_manager'], '/procurement': ['procurement', 'item_manager', 'admin'], '/admin': ['admin'] }

export default defineNuxtRouteMiddleware(async (to) => {
  const { user, loaded, refresh } = useAuth()
  if (!loaded.value) await refresh().catch(() => {})
  if (OPEN.includes(to.path)) return
  if (!user.value) return navigateTo('/login')
  if (user.value.mustChangePassword && to.path !== '/account') return navigateTo('/account')
  for (const [prefix, roles] of Object.entries(ROLE_PREFIX)) if (to.path.startsWith(prefix) && !roles.includes(user.value.role)) return navigateTo(homeFor(user.value.role))
  if (to.path === '/') return navigateTo(homeFor(user.value.role))
})
