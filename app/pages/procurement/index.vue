<script setup lang="ts">
// Procurement: re-cost a product with the approved submissions; compare with SAP and last year; AI answer.
const { user } = useAuth()
const { data: products } = await useFetch<any>('/api/products', { server: false })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())
const productId = ref(''); const asOf = ref(today); const includePending = ref(false)
const c = ref<any>(null); const answer = ref<any>(null); const loading = ref(false); const aiLoading = ref(false); const err = ref('')
async function load() {
  if (!productId.value) return
  err.value = ''; loading.value = true; answer.value = null
  try { c.value = await $fetch(`/api/products/${productId.value}/compare`, { query: { asOf: asOf.value, pending: includePending.value ? '1' : '0' } }) }
  catch (e) { err.value = errorMessage(e) }
  finally { loading.value = false }
}
async function explain() {
  aiLoading.value = true; err.value = ''
  try { const r = await $fetch<any>(`/api/products/${productId.value}/explain`, { method: 'POST', body: { asOf: asOf.value, includePending: includePending.value } }); c.value = r.comparison; answer.value = r.answer }
  catch (e) { err.value = errorMessage(e) }
  finally { aiLoading.value = false }
}
const money = (s: string | null) => s == null ? '-' : (Number(s) > 0 ? '+' : '') + s
const statusText: Record<string, string> = { explained: 'Explained by submission', partly: 'Partly explained', vague_only: 'Only vague reasons', no_submitted_reason: 'No submitted reason', fx_only: 'Exchange rate only', unchanged: 'No change vs SAP' }
const ai = computed(() => Object.fromEntries((answer.value?.items || []).map((i: any) => [i.item, i])))
</script>

<template>
  <div>
    <h1>Why does this product's cost change?</h1>
    <section class="card">
      <div class="row">
        <div style="flex:1 1 280px"><label for="p">Product</label><select id="p" v-model="productId" @change="load"><option value="" disabled>Choose a product</option><option v-for="p in products?.products" :key="p.id" :value="p.id">{{ p.id }} - {{ p.description }}</option></select></div>
        <div><label for="d">Prices in force on</label><input id="d" v-model="asOf" type="date" @change="load"></div>
        <label style="font-weight:400"><input v-model="includePending" type="checkbox" @change="load"> Include pending (what-if)</label>
      </div>
      <p v-if="loading"><span class="spinner" aria-hidden="true" /> Re-costing…</p>
      <p v-if="err" class="alert error" role="alert">{{ err }}</p>
    </section>
    <template v-if="c">
      <section class="card">
        <h2>{{ c.product.id }} {{ c.product.description }}</h2>
        <div class="kpis">
          <div class="kpi"><div class="l">Last year ({{ c.totals.oldDate }})</div><div class="v">{{ c.totals.old ?? '-' }} MYR</div></div>
          <div class="kpi"><div class="l">SAP now ({{ c.sapCostingDate }})</div><div class="v">{{ c.totals.sap }} MYR</div></div>
          <div class="kpi"><div class="l">Re-costed with {{ c.includePending ? 'approved + pending' : 'approved' }} prices ({{ c.asOf }})</div><div class="v">{{ c.totals.new }} MYR</div></div>
          <div class="kpi"><div class="l">Change vs SAP</div><div :class="['v', Number(c.totals.changeVsSap) > 0 ? 'up' : Number(c.totals.changeVsSap) < 0 ? 'down' : '']">{{ money(c.totals.changeVsSap) }} ({{ c.totals.changeVsSapPct }} %)</div></div>
          <div class="kpi"><div class="l">Change vs last year</div><div :class="['v', Number(c.totals.changeVsOld) > 0 ? 'up' : 'down']">{{ money(c.totals.changeVsOld) }} ({{ c.totals.changeVsOldPct }} %)</div></div>
          <div class="kpi"><div class="l">Our re-costing reproduces SAP</div><div :class="['v', c.reproducesSap ? 'down' : 'up']">{{ c.reproducesSap ? 'Yes' : 'NO - check import' }}</div></div>
        </div>
        <p class="hint">Material cost only. Last year: {{ c.sources.old }}. SAP: {{ c.sources.sap }}.</p>
        <button v-if="user?.role === 'procurement'" type="button" :disabled="aiLoading" @click="explain"><span v-if="aiLoading" class="spinner" aria-hidden="true" /> {{ aiLoading ? 'Asking the AI (up to 30 seconds)…' : 'Explain the change (AI)' }}</button>
      </section>
      <section v-if="answer" class="card" aria-live="polite">
        <h2>{{ answer.source === 'ai' ? 'Answer (AI, checked against the submissions)' : 'Answer (rule-based, without AI)' }}</h2>
        <p v-if="answer.source !== 'ai'" class="alert warn">AI not used: {{ answer.error }}. The comparison and the submitted reasons below are complete.</p>
        <p>{{ answer.summary }}</p>
        <p v-if="answer.themes?.length"><span v-for="t in answer.themes" :key="t.theme" class="badge" style="margin-right:6px">{{ t.theme }} · {{ t.items.length }} item(s) {{ t.evidence.join(', ') }}</span></p>
        <p v-if="answer.validation && answer.source === 'ai'" class="hint">Checks: {{ answer.validation.citations }} citations, {{ answer.validation.inventedCount }} removed as not in the data, {{ answer.validation.statusCorrected.length }} statuses corrected. {{ answer.model }}, {{ answer.promptVersion }}<template v-if="answer.usage">, {{ (answer.usage.ms / 1000).toFixed(1) }} s</template>.</p>
      </section>
      <section class="card">
        <h2>Items (largest change first)</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Item</th><th>Description</th><th class="num hide-sm">Last year</th><th class="num">SAP now</th><th class="num">Re-costed</th><th class="num">vs SAP</th><th class="num">Share</th><th class="num hide-sm">vs last year</th><th>Reason</th></tr></thead>
          <tbody>
            <template v-for="i in c.items" :key="i.itemNo">
              <tr>
                <td>{{ i.itemId }}</td><td>{{ i.description }}</td><td class="num hide-sm">{{ i.oldValue ?? '-' }}</td><td class="num">{{ i.sapValue }}</td><td class="num">{{ i.newValue }}</td>
                <td :class="['num', i.direction]">{{ i.direction === 'up' ? '▲ ' : i.direction === 'down' ? '▼ ' : '' }}{{ money(i.changeVsSap) }}</td><td class="num">{{ i.shareVsSap ? i.shareVsSap + ' %' : '' }}</td>
                <td :class="['num hide-sm', i.directionVsOld]">{{ money(i.changeVsOld) }}</td>
                <td><span :class="['badge', 'b-' + i.status]">{{ statusText[i.status] || i.status }}</span></td>
              </tr>
              <tr v-if="i.drivers.length || ai[i.itemId]">
                <td colspan="9">
                  <p v-if="ai[i.itemId]" style="margin:2px 0"><strong>{{ answer.source === 'ai' ? 'AI' : 'Summary' }}:</strong> {{ ai[i.itemId].explanation }}</p>
                  <div v-for="d in i.drivers" :key="d.evidence" class="quote">
                    <strong>{{ d.evidence }}</strong> “{{ c.evidence[d.evidence].reason }}”
                    <span v-if="c.evidence[d.evidence].quality !== 'ok'" class="badge b-flag">{{ c.evidence[d.evidence].quality }}</span>
                    <span class="src">{{ d.supplier }} · {{ d.from ?? '?' }} → {{ d.to }} · effective {{ c.evidence[d.evidence].effective }} · {{ c.evidence[d.evidence].status }}<template v-if="c.evidence[d.evidence].approvedBy"> by {{ c.evidence[d.evidence].approvedBy }}</template></span>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </table></div>
      </section>
      <section v-if="c.flags.length || answer?.flags?.length" class="card"><h2>Check before you send this answer</h2><ul><li v-for="f in [...new Set([...(c.flags || []), ...(answer?.flags || [])])]" :key="f">{{ f }}</li></ul></section>
    </template>
  </div>
</template>
