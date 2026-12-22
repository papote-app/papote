<script setup lang="ts">
const emit = defineEmits<{ insert: [char: string] }>()
const chars = ['é', 'è', 'ê', 'à', 'â', 'ç', 'ù', 'û', 'î', 'ï', 'ô', 'ë', 'œ']
</script>

<template>
  <div class="accent-bar" role="toolbar" aria-label="Caractères spéciaux">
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
</template>
