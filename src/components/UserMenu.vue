<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { initials } from '../lib/avatar'
import { DAILY_GOAL, plural } from '../lib/streak'
import { startDayClock, streak } from '../lib/today'

const props = defineProps<{ name: string }>()

const open = ref(false)
const root = ref<HTMLElement>()
const days = computed(() => `${streak.value.count} ${plural(streak.value.count, 'jour')}`)
const today = computed(() => `${streak.value.todayCount} ${plural(streak.value.todayCount, 'exercice')} aujourd'hui`)
const goal = computed(() =>
  streak.value.todayDone
    ? 'Objectif du jour atteint\u00a0!'
    : `Encore ${DAILY_GOAL - streak.value.todayCount} pour l'objectif du jour`,
)
const label = computed(() => `Compte de ${props.name}. Série : ${days.value}. ${today.value}. ${goal.value}`)

function onPointerDown(e: PointerEvent) {
  if (!root.value?.contains(e.target as Node)) open.value = false
}
function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}

let stop: (() => void) | undefined
onMounted(() => {
  stop = startDayClock()
  document.addEventListener('pointerdown', onPointerDown)
  document.addEventListener('keydown', onKeyDown)
})
onUnmounted(() => {
  stop?.()
  document.removeEventListener('pointerdown', onPointerDown)
  document.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <div ref="root" class="user-menu">
    <button type="button" class="user-button" :aria-label="label" :aria-expanded="open" @click="open = !open">
      <span class="flame" :class="{ off: !streak.todayDone }">🔥</span>
      <span class="avatar">{{ initials(name) }}</span>
    </button>
    <Transition name="popover">
      <div v-if="open" class="popover" role="status">
        <strong>{{ days }}</strong>
        <span>{{ today }}</span>
        <span class="muted">{{ goal }}</span>
      </div>
    </Transition>
  </div>
</template>
