<script setup lang="ts">
const { data, pending, error } = await useFetch<any>('/api/submissions', { server: false })
</script>

<template>
  <div>
    <h1>My submissions</h1>
    <section class="card">
      <p v-if="pending">Loading…</p>
      <p v-else-if="error" class="alert error">Could not load your submissions.</p>
      <p v-else-if="!data?.submissions.length">You have not submitted any prices yet.</p>
      <div v-else class="table-wrap"><table>
        <thead><tr><th>Ref</th><th>Item</th><th class="num">Price</th><th>Effective</th><th>Reason</th><th>Status</th><th>Decision</th><th class="hide-sm">Submitted</th></tr></thead>
        <tbody><tr v-for="s in data.submissions" :key="s.id">
          <td>{{ s.ref }}</td><td>{{ s.itemId }} {{ s.itemDescription }}</td><td class="num">{{ s.currency }} {{ s.price }} /{{ s.per }}</td><td>{{ s.effectiveDate }}</td>
          <td>{{ s.reason }}</td><td><span :class="['badge', 'b-' + s.displayStatus.replace(/[ ,]+/g, '-')]">{{ s.displayStatus }}</span></td>
          <td>{{ s.decisionReason || '' }}</td><td class="hide-sm">{{ new Date(s.submittedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) }}</td>
        </tr></tbody>
      </table></div>
      <p class="hint">History is kept: nothing is overwritten. A new price is a new submission.</p>
    </section>
  </div>
</template>
