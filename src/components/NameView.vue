<script setup lang="ts">
import { computed, ref } from 'vue'
import { login } from '../lib/sync'

const name = ref('')
const clean = computed(() => name.value.trim().replace(/\s+/g, ' '))
const valid = computed(() => clean.value.length > 0 && [...clean.value].length <= 40)

function submit() {
  if (valid.value) login(clean.value)
}
</script>

<template>
  <section class="card name-view">
    <h1>Bonjour&nbsp;!</h1>
    <p>Comment tu t'appelles&nbsp;? Avec le même nom, tu retrouves tes progrès sur tous tes appareils.</p>
    <form @submit.prevent="submit">
      <input
        v-model="name"
        class="name-input"
        type="text"
        maxlength="40"
        autocomplete="nickname"
        autocapitalize="words"
        enterkeyhint="go"
        placeholder="Ton prénom"
        aria-label="Ton prénom"
        autofocus
      />
      <button class="primary big" type="submit" :disabled="!valid">C'est moi&nbsp;!</button>
    </form>
    <p class="muted small">Il n'y a pas de mot de passe&nbsp;: toute personne qui connaît ce nom peut utiliser ce profil.</p>
  </section>
</template>
