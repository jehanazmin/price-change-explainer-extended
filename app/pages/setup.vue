<script setup lang="ts">
const route = useRoute()
const f = reactive({ token: String(route.query.token || ''), name: '', email: '', password: '', confirm: '' })
const error = ref(''); const done = ref(false); const busy = ref(false)
const status = ref<{ needsSetup: boolean, setupEnabled: boolean } | null>(null)
onMounted(async () => { status.value = await $fetch<any>('/api/setup/status') })
async function submit() {
  error.value = ''
  if (f.password !== f.confirm) { error.value = 'The two passwords are not the same.'; return }
  busy.value = true
  try { await $fetch('/api/setup/admin', { method: 'POST', body: { token: f.token, name: f.name, email: f.email, password: f.password } }); done.value = true }
  catch (e) { error.value = errorMessage(e) }
  finally { busy.value = false }
}
</script>

<template>
  <section class="card" style="max-width:520px;margin:30px auto">
    <h1>Create the first administrator</h1>
    <p v-if="!status">Loading…</p>
    <p v-else-if="done" class="alert ok" role="status">Administrator created. <NuxtLink to="/login">Sign in</NuxtLink>.</p>
    <p v-else-if="!status.needsSetup" class="alert ok">Setup is complete. <NuxtLink to="/login">Sign in</NuxtLink>.</p>
    <p v-else-if="!status.setupEnabled" class="alert warn">Setup is closed. Set NUXT_SETUP_TOKEN and restart, or run <code>npm run create-admin</code> (see the runbook).</p>
    <form v-else novalidate @submit.prevent="submit">
      <div class="field"><label for="token">Setup token</label><input id="token" v-model="f.token" type="password" autocomplete="off"><div class="hint">The one-time value of NUXT_SETUP_TOKEN (the Windows program fills it in for you).</div></div>
      <div class="field"><label for="name">Your name</label><input id="name" v-model="f.name" autocomplete="name"></div>
      <div class="field"><label for="email">Email</label><input id="email" v-model="f.email" type="email" autocomplete="username"></div>
      <div class="field"><label for="pw">Password</label><input id="pw" v-model="f.password" type="password" autocomplete="new-password" aria-describedby="pwhint"><div id="pwhint" class="hint">At least 12 characters, with letters and numbers. There is no default password.</div></div>
      <div class="field"><label for="pw2">Repeat password</label><input id="pw2" v-model="f.confirm" type="password" autocomplete="new-password"></div>
      <p v-if="error" class="alert error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="busy">Create administrator</button>
    </form>
  </section>
</template>
