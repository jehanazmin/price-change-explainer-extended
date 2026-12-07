<script setup lang="ts">
const { data, refresh } = await useFetch<any>('/api/admin/imports', { server: false })
const busy = ref(false); const msg = ref(''); const err = ref('')
const problems = computed(() => (data.value?.issues || []).filter((i: any) => i.kind !== 'cleaned'))
const cleaned = computed(() => (data.value?.issues || []).filter((i: any) => i.kind === 'cleaned'))
async function run() {
  busy.value = true; msg.value = ''; err.value = ''
  try { const r = await $fetch<any>('/api/admin/import', { method: 'POST' }); msg.value = r.status === 'ok' ? `Import ${r.runId} finished: ${r.recost.matched}/${r.recost.lines} SAP lines reproduced, ${r.issues} problem(s) to check, ${r.cleaned} cells cleaned automatically.` : `Import failed: ${r.error}`; await refresh() }
  catch (e) { err.value = errorMessage(e) }
  finally { busy.value = false }
}
</script>

<template>
  <div>
    <h1>Legacy import (read only)</h1>
    <section class="card">
      <p>Reads the SAP export files and the company's Excel files. Can be run again at any time; accounts and submissions are not touched.</p>
      <button type="button" :disabled="busy" @click="run"><span v-if="busy" class="spinner" aria-hidden="true" /> Run import now</button>
      <p v-if="msg" class="alert ok" role="status">{{ msg }}</p><p v-if="err" class="alert error" role="alert">{{ err }}</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Run</th><th>Finished</th><th>Status</th><th>SAP costing date</th><th>Re-costing check</th><th>Counts</th></tr></thead>
        <tbody><tr v-for="r in data?.runs" :key="r.id"><td>{{ r.id }}</td><td>{{ r.finished_at }}</td><td>{{ r.status }} {{ r.error || '' }}</td><td>{{ r.sap_costing_date }}</td>
          <td>{{ r.recost_check ? `${r.recost_check.matched}/${r.recost_check.lines} lines, ${r.recost_check.productsMatched}/${r.recost_check.products} products` : '' }}</td><td><code>{{ JSON.stringify(r.counts) }}</code></td></tr></tbody>
      </table></div>
    </section>
    <section class="card">
      <h2>Needs checking ({{ problems.length }})</h2>
      <p class="hint">Unknown suppliers and items are kept and flagged, not dropped. Price conflicts: the price list and SAP disagree. sap_not_updated: an approved price SAP does not have yet.</p>
      <p v-if="!problems.length">Nothing to check.</p>
      <div v-else class="table-wrap"><table><thead><tr><th>Kind</th><th>Where</th><th>Problem</th></tr></thead>
        <tbody><tr v-for="(i, k) in problems" :key="k"><td>{{ i.kind }}</td><td>{{ i.ref }}</td><td>{{ i.message }}</td></tr></tbody></table></div>
      <details v-if="cleaned.length" style="margin-top:12px">
        <summary class="muted">{{ cleaned.length }} cells cleaned automatically (prices typed as text such as 'MYR 8.14', price units written as 'pc'); the source files are not changed</summary>
        <ul class="muted"><li v-for="(i, k) in cleaned" :key="k">{{ i.ref }}: {{ i.message }}</li></ul>
      </details>
    </section>
  </div>
</template>
