<script setup lang="ts">
import { computed } from 'vue'
import { initials } from '../lib/avatar'

const props = defineProps<{ name: string }>()
const text = computed(() => initials(props.name))
</script>

<template>
  <button type="button" class="avatar" :title="name" :aria-label="`Compte de ${name}`">{{ text }}</button>
</template>
