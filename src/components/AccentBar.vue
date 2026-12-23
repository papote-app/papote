<script setup lang="ts">
import { progress } from '../lib/store'

const emit = defineEmits<{ insert: [char: string] }>()
const chars = ['é', 'è', 'ê', 'à', 'â', 'ç', 'ù', 'û', 'î', 'ï', 'ô', 'ë', 'œ']
</script>

<template>
  <div class="accents">
    <button
      type="button"
      class="accent-toggle"
      tabindex="-1"
      :aria-expanded="progress.settings.showAccents"
      @pointerdown.prevent
      @mousedown.prevent
      @click="progress.settings.showAccents = !progress.settings.showAccents"
    >
      <svg class="accent-icon" viewBox="0 0 24 16" aria-hidden="true">
        <rect x="1" y="1" width="22" height="14" rx="2.5" />
        <path d="M5 5h.01M9 5h.01M13 5h.01M17 5h.01M5 8h.01M9 8h.01M13 8h.01M17 8h.01M8 11.5h8" />
      </svg>
      Accents
      <span aria-hidden="true">{{ progress.settings.showAccents ? '▴' : '▾' }}</span>
    </button>
    <div v-if="progress.settings.showAccents" class="accent-bar" role="toolbar" aria-label="Caractères spéciaux">
      <button
        v-for="c in chars"
        :key="c"
        type="button"
        tabindex="-1"
        @pointerdown.prevent
        @mousedown.prevent
        @click="emit('insert', c)"
      >
        {{ c }}
      </button>
    </div>
  </div>
</template>
