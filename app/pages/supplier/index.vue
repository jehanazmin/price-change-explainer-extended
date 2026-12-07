<script setup lang="ts">
// Supplier: submit a new price for one of their own items. Checked here and again on the server.
const { data, pending: loading, error: loadError, refresh } = await useFetch<any>('/api/supplier/items', { server: false })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date())
const f = reactive({ itemId: '', price: '', currency: 'MYR', per: 1, effectiveDate: '', reason: '' })
const errors = reactive<Record<string, string>>({ itemId: '', price: '', effectiveDate: '', reason: '' })
const msg = ref(''); const serverError = ref(''); const busy = ref(false)
const item = computed(() => data.value?.items.find((i: any) => i.id === f.itemId))
watch(item, (i) => { if (i?.current) { f.currency = i.current.currency; f.per = i.current.per } })

function validate() {
  for (const k of Object.keys(errors)) errors[k] = ''
  if (!f.itemId) errors.itemId = 'Choose an item.'
  if (!/^\d{1,9}(\.\d{1,6})?$/.test(f.price.trim()) || Number(f.price) <= 0) errors.price = 'Enter a price above 0, e.g. 12.50 (up to 6 decimals, no currency sign).'
  if (!f.effectiveDate) errors.effectiveDate = 'Choose the date the price starts.'
  else if (f.effectiveDate < today) errors.effectiveDate = 'The date cannot be in the past.'
  if (f.reason.trim().length < 10) errors.reason = 'Give the reason for the change (at least 10 characters).'
  return Object.values(errors).every(v => !v)
}
async function submit() {
  msg.value = ''; serverError.value = ''
  if (!validate()) return
  busy.value = true
  try {
    const r = await $fetch<any>('/api/submissions', { method: 'POST', body: { ...f, price: f.price.trim(), reason: f.reason.trim() } })
    msg.value = `Submitted as ${r.submission.ref}. Status: pending approval.` + (r.submission.flagged ? ` Flagged for the item manager: ${r.submission.flagReason}.` : '')
    Object.assign(f, { price: '', effectiveDate: '', reason: '' }); await refresh()
  }
  catch (e) { serverError.value = errorMessage(e) }
  finally { busy.value = false }
}
</script>

<template>
  <div>
    <h1>Submit a new price</h1>
    <section class="card">
      <p v-if="loading">Loading your items…</p>
      <p v-else-if="loadError" class="alert error">Could not load your items. Please reload the page.</p>
      <p v-else-if="!data?.items.length" class="alert warn">No items are linked to your company yet. Contact the item manager.</p>
      <form v-else novalidate @submit.prevent="submit">
        <div class="field">
          <label for="item">Item</label>
          <select id="item" v-model="f.itemId" :aria-invalid="!!errors.itemId" aria-describedby="item-err">
            <option value="" disabled>Choose one of your items</option>
            <option v-for="i in data.items" :key="i.id" :value="i.id">{{ i.id }} - {{ i.description }}</option>
          </select>
          <div id="item-err" class="error-text" role="alert">{{ errors.itemId }}</div>
          <div v-if="item?.current" class="hint">Current price: {{ item.current.currency }} {{ item.current.price }} per {{ item.current.per }} (since {{ item.current.since }}, from {{ item.current.source }})</div>
        </div>
        <div class="grid">
          <div class="field"><label for="price">New price</label><input id="price" v-model="f.price" inputmode="decimal" autocomplete="off" :aria-invalid="!!errors.price" aria-describedby="price-err"><div id="price-err" class="error-text" role="alert">{{ errors.price }}</div></div>
          <div class="field"><label for="cur">Currency</label><select id="cur" v-model="f.currency"><option>MYR</option><option>USD</option><option>EUR</option><option>CNY</option></select></div>
          <div class="field"><label for="per">Price per</label><select id="per" v-model.number="f.per"><option :value="1">1 unit</option><option :value="100">100 units</option><option :value="1000">1000 units</option></select></div>
          <div class="field"><label for="eff">Effective date</label><input id="eff" v-model="f.effectiveDate" type="date" :min="today" :aria-invalid="!!errors.effectiveDate" aria-describedby="eff-err eff-hint"><div id="eff-hint" class="hint">Malaysia time. The price applies from this date once approved.</div><div id="eff-err" class="error-text" role="alert">{{ errors.effectiveDate }}</div></div>
        </div>
        <div class="field"><label for="reason">Reason for the change (required)</label><textarea id="reason" v-model="f.reason" maxlength="500" :aria-invalid="!!errors.reason" aria-describedby="reason-err reason-hint" /><div id="reason-hint" class="hint">Be specific, e.g. "Aluminium ingot price +8 % since September". {{ f.reason.length }}/500</div><div id="reason-err" class="error-text" role="alert">{{ errors.reason }}</div></div>
        <p v-if="serverError" class="alert error" role="alert">{{ serverError }}</p>
        <p v-if="msg" class="alert ok" role="status">{{ msg }}</p>
        <button type="submit" :disabled="busy"><span v-if="busy" class="spinner" aria-hidden="true" /> Submit for approval</button>
      </form>
    </section>
    <section v-if="data?.items.length" class="card">
      <h2>Your items and current prices</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>Item</th><th>Description</th><th class="num">Price</th><th>Per</th><th>Since</th><th>Source</th></tr></thead>
        <tbody><tr v-for="i in data.items" :key="i.id"><td>{{ i.id }}</td><td>{{ i.description }}</td><td class="num">{{ i.current ? `${i.current.currency} ${i.current.price}` : '-' }}</td><td>{{ i.current?.per }}</td><td>{{ i.current?.since }}</td><td>{{ i.current?.source }}</td></tr></tbody>
      </table></div>
    </section>
  </div>
</template>
