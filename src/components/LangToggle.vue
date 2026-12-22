<script setup lang="ts">
import type { Lang } from '../types'
import { progress } from '../lib/store'

const langs: Lang[] = ['fr', 'de']
</script>

<template>
  <div class="lang-toggle" role="group" aria-label="Langue des explications">
    <button
      v-for="l in langs"
      :key="l"
      type="button"
      :class="{ active: progress.settings.explanationLang === l }"
      :aria-pressed="progress.settings.explanationLang === l"
      @click="progress.settings.explanationLang = l"
    >
      {{ l.toUpperCase() }}
    </button>
  </div>
</template>
