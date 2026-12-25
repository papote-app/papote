<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { DAILY_GOAL, plural } from '../lib/streak'
import { startDayClock, streak } from '../lib/today'

const label = computed(() => {
  const { count, todayCount, todayDone } = streak.value
  const today = todayDone ? `${todayCount}, objectif atteint` : `${todayCount} sur ${DAILY_GOAL}`
  return `Série : ${count} ${plural(count, 'jour')} de suite. Exercices et traductions aujourd'hui : ${today}.`
})

let stop: (() => void) | undefined
onMounted(() => (stop = startDayClock()))
onUnmounted(() => stop?.())
</script>

<template>
  <button type="button" class="streak-badge" :aria-label="label" :title="label">
    <span class="flame" :class="{ off: !streak.todayDone }">🔥</span>
    <strong>{{ streak.count }}</strong>
    <span class="today-count">{{ streak.todayDone ? `✓ ${streak.todayCount}` : `${streak.todayCount}/${DAILY_GOAL}` }}</span>
  </button>
</template>
