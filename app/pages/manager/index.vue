<script setup lang="ts">
// Item manager: approve or reject submissions (reason checked), export approved prices for SAP.
const status = ref('pending')
const { data, pending, error, refresh } = await useFetch<any>('/api/submissions', { query: { status }, server: false })
const batches = await useFetch<any>('/api/export/batches', { server: false })
const notes = reactive<Record<number, string>>({}); const checked = reactive<Record<number, boolean>>({})
const msg = ref(''); const err = ref('')
async function decide(id: number, decision: 'approve' | 'reject') {
  msg.value = ''; err.value = ''
  try {
    const r = await $fetch<any>(`/api/submissions/${id}/decision`, { method: 'POST', body: { decision, reasonChecked: !!checked[id], note: notes[id] || '' } })
    msg.value = `${r.submission.ref} ${r.submission.status}.`; await refresh()
  }
  catch (e) { err.value = errorMessage(e) }
}
async function exportSap() {
  msg.value = ''; err.value = ''
  try {
    const r = await $fetch<any>('/api/export/sap', { method: 'POST' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([r.content], { type: 'text/csv' })); a.download = r.fileName; a.click()
    msg.value = `Exported ${r.rows} approved price(s) to ${r.fileName}. Enter them in SAP (ME12 / info records).`; await batches.refresh(); await refresh()
  }
  catch (e) { err.value = errorMessage(e) }
}
</script>

<template>
  <div>
    <h1>Approval queue</h1>
    <section class="card">
      <div class="row">
        <div><label for="st">Show</label><select id="st" v-model="status"><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All</option></select></div>
        <button class="secondary" type="button" @click="exportSap">Export approved prices for SAP</button>
      </div>
      <p v-if="msg" class="alert ok" role="status">{{ msg }}</p><p v-if="err" class="alert error" role="alert">{{ err }}</p>
      <p v-if="pending">Loading…</p>
      <p v-else-if="error" class="alert error">Could not load the queue.</p>
      <p v-else-if="!data?.submissions.length">Nothing here.</p>
      <article v-for="s in data?.submissions" v-else :key="s.id" class="card" style="margin:10px 0">
        <h2>{{ s.ref }} · {{ s.supplierName }} · item {{ s.itemId }} {{ s.itemDescription }} <span :class="['badge', 'b-' + s.status]">{{ s.displayStatus }}</span> <span v-if="s.flagged" class="badge b-flag">flagged</span></h2>
        <p><strong>{{ s.previous ? `${s.previous.currency} ${s.previous.price}/${s.previous.per}` : 'no previous price' }} → {{ s.currency }} {{ s.price }}/{{ s.per }}</strong>
          <span v-if="s.changePct" :class="Number(s.changePct) > 0 ? 'up' : 'down'"> ({{ Number(s.changePct) > 0 ? '+' : '' }}{{ s.changePct }} %)</span> from {{ s.effectiveDate }}</p>
        <p v-if="s.flagged" class="alert warn">Check carefully: {{ s.flagReason }}</p>
        <div class="quote">“{{ s.reason }}”<span class="src">Supplier's reason - submitted by {{ s.submittedBy }} on {{ new Date(s.submittedAt).toLocaleString('en-MY', { timeZone: 'Asia/Kuala_Lumpur' }) }}</span></div>
        <template v-if="s.status === 'pending'">
          <div class="field"><label><input v-model="checked[s.id]" type="checkbox"> I checked the supplier's reason (required to approve)</label></div>
          <div class="field"><label :for="'n' + s.id">Your note (required to reject)</label><input :id="'n' + s.id" v-model="notes[s.id]" maxlength="500"></div>
          <div class="row"><button type="button" :disabled="!checked[s.id]" @click="decide(s.id, 'approve')">Approve</button><button type="button" class="danger" @click="decide(s.id, 'reject')">Reject</button></div>
        </template>
        <p v-else class="muted">Decided by {{ s.decidedBy }}: {{ s.decisionReason }}<span v-if="s.exportedBatch"> · exported for SAP (batch {{ s.exportedBatch }})</span></p>
      </article>
    </section>
    <section class="card">
      <h2>SAP export files</h2>
      <p class="hint">SAP cannot be written to. Each export lists approved prices not exported before; the item manager enters them in SAP.</p>
      <ul><li v-for="b in batches.data.value?.batches" :key="b.id"><a :href="`/api/export/batches/${b.id}`">{{ b.file_name }}</a> - {{ b.rows }} price(s), {{ b.created_by }}</li></ul>
    </section>
  </div>
</template>
