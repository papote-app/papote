<script setup lang="ts">
import { onMounted, ref } from 'vue'
import type { Rule } from '../types'
import { ruleText } from '../lib/store'
import LangToggle from './LangToggle.vue'

defineProps<{ rule: Rule }>()
const emit = defineEmits<{ close: [] }>()

const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog ref="dialog" class="rule-dialog" aria-labelledby="rule-dialog-title" @close="emit('close')" @click.self="dialog?.close()">
    <div class="rule-dialog-body">
      <div class="rule-dialog-head">
        <LangToggle />
        <button type="button" class="ghost" autofocus @click="dialog?.close()">Fermer</button>
      </div>
      <h2 id="rule-dialog-title">{{ ruleText(rule.label) }}</h2>
      <p>{{ ruleText(rule.explanation) }}</p>
    </div>
  </dialog>
</template>
