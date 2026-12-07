<script setup lang="ts">
const { data, refresh } = await useFetch<any>('/api/admin/users', { server: false })
const sup = await useFetch<any>('/api/admin/suppliers', { server: false })
const f = reactive({ name: '', email: '', role: 'supplier', supplierId: '', password: '' })
const msg = ref(''); const err = ref('')
const roleName: Record<string, string> = { supplier: 'Supplier', item_manager: 'Item manager', procurement: 'Procurement', admin: 'Administrator' }
async function create() {
  msg.value = ''; err.value = ''
  try {
    await $fetch('/api/admin/users', { method: 'POST', body: { ...f, supplierId: f.role === 'supplier' ? f.supplierId : null } })
    msg.value = `Account ${f.email} created. Give the person the temporary password; they must change it at first sign-in.`
    Object.assign(f, { name: '', email: '', password: '' }); await refresh()
  }
  catch (e) { err.value = errorMessage(e) }
}
async function act(id: number, action: string) {
  msg.value = ''; err.value = ''
  const body: any = { action }
  if (action === 'reset_password') { const p = window.prompt('New temporary password (min 12 characters, letters and numbers):'); if (!p) return; body.password = p }
  try { await $fetch(`/api/admin/users/${id}`, { method: 'PATCH', body }); msg.value = 'Done.'; await refresh() }
  catch (e) { err.value = errorMessage(e) }
}
const locked = (u: any) => u.locked_until && new Date(u.locked_until) > new Date()
</script>

<template>
  <div>
    <h1>Accounts</h1>
    <section class="card">
      <h2>Create an account</h2>
      <form novalidate @submit.prevent="create">
        <div class="grid">
          <div class="field"><label for="n">Name</label><input id="n" v-model="f.name"></div>
          <div class="field"><label for="e">Email</label><input id="e" v-model="f.email" type="email"></div>
          <div class="field"><label for="r">Role</label><select id="r" v-model="f.role"><option v-for="(v, k) in roleName" :key="k" :value="k">{{ v }}</option></select></div>
          <div v-if="f.role === 'supplier'" class="field"><label for="s">Supplier</label><select id="s" v-model="f.supplierId"><option value="" disabled>Choose</option><option v-for="s in sup.data.value?.suppliers.filter((x: any) => x.known_in_sap)" :key="s.id" :value="s.id">{{ s.name }} ({{ s.id }})</option></select></div>
          <div class="field"><label for="pw">Temporary password</label><input id="pw" v-model="f.password" type="password" autocomplete="new-password"><div class="hint">12+ characters, letters and numbers.</div></div>
        </div>
        <button type="submit">Create account</button>
      </form>
      <p v-if="msg" class="alert ok" role="status">{{ msg }}</p><p v-if="err" class="alert error" role="alert">{{ err }}</p>
    </section>
    <section class="card">
      <h2>All accounts</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Supplier</th><th>State</th><th>Actions</th></tr></thead>
        <tbody><tr v-for="u in data?.users" :key="u.id">
          <td>{{ u.name }}</td><td>{{ u.email }}</td><td>{{ roleName[u.role] }}</td><td>{{ u.supplier_name || '' }}</td>
          <td><span v-if="u.disabled" class="badge b-rejected">disabled</span><span v-else-if="locked(u)" class="badge b-pending">locked</span><span v-else class="badge b-approved">active</span></td>
          <td class="row" style="gap:6px">
            <button v-if="!u.disabled" class="secondary" type="button" @click="act(u.id, 'disable')">Disable</button>
            <button v-else class="secondary" type="button" @click="act(u.id, 'enable')">Enable</button>
            <button v-if="locked(u)" class="secondary" type="button" @click="act(u.id, 'unlock')">Unlock</button>
            <button class="secondary" type="button" @click="act(u.id, 'reset_password')">Reset password</button>
          </td>
        </tr></tbody>
      </table></div>
    </section>
  </div>
</template>
