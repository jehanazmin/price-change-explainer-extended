export interface SessionUser { id: number, email: string, name: string, role: 'supplier' | 'item_manager' | 'procurement' | 'admin', supplierId: string | null, mustChangePassword: boolean }

export function useAuth() {
  const user = useState<SessionUser | null>('user', () => null)
  const supplier = useState<{ id: string, name: string } | null>('supplier', () => null)
  const loaded = useState('authLoaded', () => false)
  async function refresh() {
    const r = await $fetch<{ user: SessionUser | null, supplier?: any }>('/api/auth/me')
    user.value = r.user
    supplier.value = r.supplier || null
    loaded.value = true
  }
  async function logout() {
    await $fetch('/api/auth/logout', { method: 'POST' })
    user.value = null
    await navigateTo('/login')
  }
  return { user, supplier, loaded, refresh, logout }
}

export const homeFor = (role?: string) => ({ supplier: '/supplier', item_manager: '/manager', procurement: '/procurement', admin: '/admin' } as Record<string, string>)[role || ''] || '/login'

/** Plain-language message from an API error (including form field messages). */
export function errorMessage(e: any): string {
  const d = e?.data
  const fields = d?.data?.fields as { field: string, message: string }[] | undefined
  if (fields?.length) return fields.map(f => f.message).join('. ')
  return d?.statusMessage || d?.message || e?.statusMessage || 'Something went wrong. Please try again.'
}
