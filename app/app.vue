<script setup lang="ts">
const { user, supplier, logout } = useAuth()
const roleName: Record<string, string> = { supplier: 'Supplier', item_manager: 'Item manager', procurement: 'Procurement', admin: 'Administrator' }
const notes = ref<{ id: number, at: string, subject: string, body: string }[]>([])
watch(user, async (u) => { notes.value = u ? (await $fetch<any>('/api/notifications').catch(() => ({ notifications: [] }))).notifications : [] }, { immediate: true })
</script>

<template>
  <div>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <span class="brand">Randicor Epic · Supplier prices</span>
      <nav v-if="user" aria-label="Main" class="row" style="gap:16px">
        <template v-if="user.role === 'supplier'"><NuxtLink to="/supplier">Submit price</NuxtLink><NuxtLink to="/supplier/history">My submissions</NuxtLink></template>
        <template v-if="user.role === 'item_manager'"><NuxtLink to="/manager">Approval queue</NuxtLink><NuxtLink to="/procurement">Products</NuxtLink></template>
        <template v-if="user.role === 'procurement'"><NuxtLink to="/procurement">Products</NuxtLink></template>
        <template v-if="user.role === 'admin'"><NuxtLink to="/admin">Accounts</NuxtLink><NuxtLink to="/admin/imports">Legacy import</NuxtLink><NuxtLink to="/admin/audit">Audit trail</NuxtLink><NuxtLink to="/admin/settings">AI settings</NuxtLink></template>
        <NuxtLink to="/account">Account</NuxtLink>
      </nav>
      <span v-if="user" class="muted" style="color:#c9d3e6">{{ user.name }} · {{ roleName[user.role] }}<template v-if="supplier"> · {{ supplier.name }}</template></span>
      <button v-if="user" class="secondary" type="button" @click="logout">Sign out</button>
    </header>
    <main id="main">
      <details v-if="user && notes.length" class="card" style="padding:10px 16px">
        <summary>Notifications ({{ notes.length }}) <span class="hint">- email is simulated; messages appear here</span></summary>
        <ul><li v-for="n in notes" :key="n.id"><strong>{{ n.subject }}</strong> - {{ n.body }} <span class="hint">({{ new Date(n.at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) }})</span></li></ul>
      </details>
      <NuxtPage />
    </main>
  </div>
</template>
