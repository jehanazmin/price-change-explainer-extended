<script setup lang="ts">
// First-run pop-up of the installed Windows program (SUBMISSION.md 3.3): AI key (tested), model, data folders
// or sample data, first administrator. Shown before anything else; the key is never shown again.
const route = useRoute()
const token = String(route.query.token || '')
const status = ref<any>(null)
const f = reactive({ provider: 'openai', model: 'gpt-4o-mini', apiKey: '', baseUrl: '', useSample: false, exportDir: '', companyDir: '', name: '', email: '', password: '', confirm: '' })
const keyMsg = ref(''); const keyOk = ref(false); const folderMsg = reactive({ exports: '', company: '' }); const folderOk = reactive({ exports: false, company: false })
const error = ref(''); const busy = ref(false); const done = ref(false)
onMounted(async () => { status.value = await $fetch('/api/first-run/status'); if (status.value.model) f.model = status.value.model })
watch(() => [f.apiKey, f.model, f.provider, f.baseUrl], () => { keyOk.value = false; keyMsg.value = '' })
async function testKey() {
  keyMsg.value = 'Testing…'
  try { const r = await $fetch<any>('/api/first-run/test-key', { method: 'POST', body: { token, provider: f.provider, model: f.model, apiKey: f.apiKey, baseUrl: f.baseUrl } }); keyOk.value = r.ok; keyMsg.value = r.message }
  catch (e) { keyOk.value = false; keyMsg.value = errorMessage(e) }
}
async function check(kind: 'exports' | 'company') {
  const path = kind === 'exports' ? f.exportDir : f.companyDir
  if (!path) return
  const r = await $fetch<any>('/api/first-run/check-folder', { method: 'POST', body: { token, path, kind } }).catch(e => ({ ok: false, message: errorMessage(e) }))
  folderOk[kind] = r.ok; folderMsg[kind] = r.message
}
async function pick(kind: 'exports' | 'company') {
  const r = await $fetch<any>('/api/first-run/pick-folder', { method: 'POST', body: { token } }).catch(() => ({ path: '' }))
  if (r.path) { if (kind === 'exports') f.exportDir = r.path; else f.companyDir = r.path; await check(kind) }
}
const canSave = computed(() => keyOk.value && (f.useSample || (folderOk.exports && folderOk.company)) && f.name && f.email && f.password && f.password === f.confirm)
async function save() {
  error.value = ''; busy.value = true
  try {
    await $fetch('/api/first-run/save', { method: 'POST', body: { token, provider: f.provider, model: f.model, apiKey: f.apiKey, baseUrl: f.baseUrl, useSample: f.useSample,
      exportDir: f.exportDir, companyDir: f.companyDir, admin: { name: f.name, email: f.email, password: f.password } } })
    f.apiKey = ''; done.value = true
    setTimeout(() => { window.location.href = '/login' }, 4000)
  }
  catch (e) { error.value = errorMessage(e) }
  finally { busy.value = false }
}
</script>

<template>
  <section class="card" style="max-width:760px;margin:20px auto">
    <h1>Set up Price Change Explainer (first run)</h1>
    <p v-if="!status">Loading…</p>
    <p v-else-if="!status.needed" class="alert ok">Setup is complete. <NuxtLink to="/login">Sign in</NuxtLink>.</p>
    <p v-else-if="done" class="alert ok" role="status">Saved. The data was imported and your administrator account was created. The system restarts and opens the sign-in page…</p>
    <form v-else novalidate @submit.prevent="save">
      <h2>1. AI service key</h2>
      <p class="hint">The key is yours; the AI service charges your account (about USD 0.0004 per question). It is stored only on this computer and never shown again in full. Get a key at platform.openai.com or console.anthropic.com.</p>
      <div class="grid">
        <div class="field"><label for="prov">AI service</label><select id="prov" v-model="f.provider"><option value="openai">OpenAI (or compatible)</option><option value="anthropic">Anthropic</option></select></div>
        <div class="field" style="grid-column: span 2"><label for="key">Key</label><input id="key" v-model="f.apiKey" type="password" autocomplete="off"></div>
      </div>
      <details><summary>Advanced</summary><div class="grid" style="margin-top:8px">
        <div class="field"><label for="model">Model</label><input id="model" v-model="f.model"></div>
        <div class="field"><label for="base">API address (optional)</label><input id="base" v-model="f.baseUrl" placeholder="https://api.openai.com/v1"></div></div></details>
      <button type="button" class="secondary" @click="testKey">Test key</button> <span role="status" :class="keyOk ? 'down' : 'up'">{{ keyMsg }}</span>

      <h2 style="margin-top:18px">2. Data from the legacy system (read only)</h2>
      <label style="font-weight:400"><input v-model="f.useSample" type="checkbox"> Use sample data (3 products, fictional) - for trying the system without the legacy system</label>
      <template v-if="!f.useSample">
        <div class="field"><label for="exp">Folder with the SAP export files</label><div class="row"><input id="exp" v-model="f.exportDir" style="flex:1" @change="check('exports')"><button type="button" class="secondary" @click="pick('exports')">Browse…</button></div>
          <div :class="folderOk.exports ? 'down' : 'error-text'" role="status">{{ folderMsg.exports }}</div></div>
        <div class="field"><label for="comp">Folder with the company's Excel files</label><div class="row"><input id="comp" v-model="f.companyDir" style="flex:1" @change="check('company')"><button type="button" class="secondary" @click="pick('company')">Browse…</button></div>
          <div :class="folderOk.company ? 'down' : 'error-text'" role="status">{{ folderMsg.company }}</div></div>
      </template>

      <h2 style="margin-top:18px">3. First administrator</h2>
      <p class="hint">There is no default password. The administrator creates the supplier, item manager and procurement accounts.</p>
      <div class="grid">
        <div class="field"><label for="an">Name</label><input id="an" v-model="f.name" autocomplete="name"></div>
        <div class="field"><label for="ae">Email</label><input id="ae" v-model="f.email" type="email" autocomplete="username"></div>
        <div class="field"><label for="ap">Password</label><input id="ap" v-model="f.password" type="password" autocomplete="new-password"><div class="hint">12+ characters, letters and numbers</div></div>
        <div class="field"><label for="ap2">Repeat password</label><input id="ap2" v-model="f.confirm" type="password" autocomplete="new-password"></div>
      </div>
      <p v-if="error" class="alert error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="!canSave || busy"><span v-if="busy" class="spinner" aria-hidden="true" /> Save and start</button>
      <p v-if="!keyOk" class="hint">“Save and start” is enabled after the key test passes.</p>
    </form>
  </section>
</template>
