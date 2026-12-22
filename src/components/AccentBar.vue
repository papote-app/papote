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
      é&nbsp;à&nbsp;ç <span aria-hidden="true">{{ progress.settings.showAccents ? '▴' : '▾' }}</span>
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
