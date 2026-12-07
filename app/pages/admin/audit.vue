<script setup lang="ts">
const action = ref('')
const { data, pending } = await useFetch<any>('/api/admin/audit', { query: { action }, server: false })
</script>

<template>
  <div>
    <h1>Audit trail</h1>
    <section class="card">
      <p v-if="data" :class="['alert', data.integrity.ok ? 'ok' : 'error']">{{ data.integrity.ok ? `Integrity check passed: ${data.integrity.rows} records, hash chain unbroken.` : `Integrity check FAILED at record ${data.integrity.brokenAt}: the trail was changed outside the application.` }}</p>
      <div class="row"><div><label for="a">Filter</label><select id="a" v-model="action"><option value="">All</option><option value="login">Logins</option><option value="submission">Submissions and decisions</option><option value="price">Price changes</option><option value="user">Accounts</option><option value="export">SAP exports</option><option value="import">Imports</option></select></div></div>
      <p class="hint">Records cannot be edited or deleted by the application (database triggers). Times in Malaysia time.</p>
      <p v-if="pending">Loading…</p>
      <div v-else class="table-wrap"><table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>What</th><th>Old</th><th>New</th><th>Reason</th></tr></thead>
        <tbody><tr v-for="r in data?.rows" :key="r.id"><td>{{ new Date(r.at).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) }}</td><td>{{ r.actor_email }}</td><td>{{ r.action }}</td><td>{{ r.entity }} {{ r.entity_id }}</td><td><code>{{ r.old_value }}</code></td><td><code>{{ r.new_value }}</code></td><td>{{ r.reason }}</td></tr></tbody>
      </table></div>
    </section>
  </div>
</template>
