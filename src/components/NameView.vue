<script setup lang="ts">
import { computed, ref } from 'vue'
import { access, login, submitCode, syncNow, user, type CodeResult } from '../lib/sync'

const askName = computed(() => !user.name)
const name = ref('')
const code = ref('')
const busy = ref(false)
const error = ref('')
const clean = computed(() => name.value.trim().replace(/\s+/g, ' '))
const valid = computed(
  () =>
    (!askName.value || (clean.value.length > 0 && [...clean.value].length <= 40)) &&
    (!access.needed || code.value.trim().length > 0),
)

const messages: Record<Exclude<CodeResult, 'ok'>, string> = {
  wrong: "Ce code d'accès n'est pas le bon.",
  limited: "Trop d'essais. Réessaie dans une minute.",
  offline: 'Pas de connexion. Réessaie quand tu es en ligne.',
  error: 'Erreur du serveur. Réessaie plus tard.',
}

async function submit() {
  if (!valid.value || busy.value) return
  error.value = ''
  if (access.needed) {
    busy.value = true
    const result = await submitCode(code.value.trim())
    busy.value = false
    if (result !== 'ok') {
      error.value = messages[result]
      return
    }
  }
  if (askName.value) login(clean.value)
  else void syncNow()
}
</script>

<template>
  <section class="card name-view">
    <h1>Bonjour&nbsp;!</h1>
    <p v-if="askName">Comment tu t'appelles&nbsp;? Avec le même nom, tu retrouves tes progrès sur tous tes appareils.</p>
    <p v-else>Pour synchroniser tes progrès sur cet appareil, saisis le code d'accès.</p>
    <form @submit.prevent="submit">
      <input
        v-if="askName"
        v-model="name"
        class="name-input"
        type="text"
        maxlength="40"
        autocomplete="nickname"
        autocapitalize="words"
        enterkeyhint="next"
        placeholder="Ton prénom"
        aria-label="Ton prénom"
        autofocus
      />
      <input
        v-if="access.needed"
        v-model="code"
        class="name-input"
        type="password"
        autocomplete="current-password"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="go"
        placeholder="Code d'accès"
        aria-label="Code d'accès"
        :autofocus="!askName"
      />
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <button class="primary big" type="submit" :disabled="!valid || busy">C'est moi&nbsp;!</button>
    </form>
    <p class="muted small">
      <template v-if="access.needed">Le code est demandé une seule fois par appareil.</template>
      Il n'y a pas de mot de passe personnel&nbsp;: toute personne qui connaît ton nom peut utiliser ce profil.
    </p>
  </section>
</template>
