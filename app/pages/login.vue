<script setup lang="ts">
const email = ref(''); const password = ref(''); const error = ref(''); const busy = ref(false)
const { refresh, user } = useAuth()
const setup = ref<{ needsSetup: boolean } | null>(null)
onMounted(async () => { setup.value = await $fetch<any>('/api/setup/status').catch(() => null) })
async function submit() {
  error.value = ''; busy.value = true
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: { email: email.value, password: password.value } })
    await refresh()
    await navigateTo(homeFor(user.value?.role))
  }
  catch (e) { error.value = errorMessage(e) }
  finally { busy.value = false }
}
</script>

<template>
  <section class="card" style="max-width:420px;margin:40px auto">
    <h1>Sign in</h1>
    <p v-if="setup?.needsSetup" class="alert warn">No accounts exist yet. The operator must create the first administrator (see the runbook, or open the setup page).</p>
    <form novalidate @submit.prevent="submit">
      <div class="field"><label for="email">Email</label><input id="email" v-model="email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="password">Password</label><input id="password" v-model="password" type="password" autocomplete="current-password" required></div>
      <p v-if="error" class="alert error" role="alert">{{ error }}</p>
      <button type="submit" :disabled="busy || !email || !password"><span v-if="busy" class="spinner" aria-hidden="true" /> Sign in</button>
    </form>
    <p class="hint">After 5 wrong passwords the account is locked for 15 minutes. Ask your administrator if you are locked out.</p>
  </section>
</template>
