<script setup lang="ts">
const { data, refresh } = await useFetch<any>('/api/admin/settings', { server: false })
const f = reactive({ provider: 'openai', model: '', apiKey: '', baseUrl: '' })
watch(data, (d) => { if (d) { f.provider = d.provider === 'anthropic' ? 'anthropic' : 'openai'; f.model = d.model } }, { immediate: true })
const msg = ref(''); const err = ref('')
async function save() {
  msg.value = ''; err.value = ''
  try { await $fetch('/api/admin/settings', { method: 'POST', body: f }); msg.value = 'Key tested and saved. The system restarts in a few seconds.'; f.apiKey = ''; setTimeout(() => refresh(), 5000) }
  catch (e) { err.value = errorMessage(e) }
}
</script>

<template>
  <section class="card" style="max-width:640px">
    <h1>AI settings</h1>
    <p>Current: {{ data?.provider }} · {{ data?.model || 'no model' }} · key {{ data?.keyHint || 'not set' }}</p>
    <template v-if="data?.installed">
      <p class="hint">If the AI service rejects the key (revoked, no credit), paste a new one here. It is tested before it is saved.</p>
      <div class="grid">
        <div class="field"><label for="p">AI service</label><select id="p" v-model="f.provider"><option value="openai">OpenAI (or compatible)</option><option value="anthropic">Anthropic</option></select></div>
        <div class="field"><label for="m">Model</label><input id="m" v-model="f.model"></div>
        <div class="field"><label for="k">New key</label><input id="k" v-model="f.apiKey" type="password" autocomplete="off"></div>
      </div>
      <button type="button" :disabled="!f.apiKey || !f.model" @click="save">Test and save</button>
      <p v-if="msg" class="alert ok" role="status">{{ msg }}</p><p v-if="err" class="alert error" role="alert">{{ err }}</p>
    </template>
    <p v-else class="hint">Server deployment: the key is the NUXT_LLM_API_KEY environment setting. See docs/runbook.md, "Rotating secrets".</p>
  </section>
</template>
