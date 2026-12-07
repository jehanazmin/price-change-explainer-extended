<script setup lang="ts">
const { user, refresh } = useAuth()
const f = reactive({ current: '', next: '', confirm: '' })
const msg = ref(''); const error = ref('')
async function submit() {
  msg.value = ''; error.value = ''
  if (f.next !== f.confirm) { error.value = 'The two new passwords are not the same.'; return }
  try { await $fetch('/api/auth/password', { method: 'POST', body: { current: f.current, next: f.next } }); msg.value = 'Password changed.'; f.current = f.next = f.confirm = ''; await refresh() }
  catch (e) { error.value = errorMessage(e) }
}
</script>

<template>
  <section class="card" style="max-width:520px">
    <h1>Your account</h1>
    <p v-if="user?.mustChangePassword" class="alert warn">Please choose your own password before you continue.</p>
    <p class="muted">{{ user?.email }}</p>
    <form novalidate @submit.prevent="submit">
      <div class="field"><label for="cur">Current password</label><input id="cur" v-model="f.current" type="password" autocomplete="current-password"></div>
      <div class="field"><label for="new">New password</label><input id="new" v-model="f.next" type="password" autocomplete="new-password" aria-describedby="h"><div id="h" class="hint">At least 12 characters, letters and numbers.</div></div>
      <div class="field"><label for="new2">Repeat new password</label><input id="new2" v-model="f.confirm" type="password" autocomplete="new-password"></div>
      <p v-if="error" class="alert error" role="alert">{{ error }}</p><p v-if="msg" class="alert ok" role="status">{{ msg }}</p>
      <button type="submit">Change password</button>
    </form>
  </section>
</template>
