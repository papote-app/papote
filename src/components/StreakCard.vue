<script setup lang="ts">
import { DAILY_GOAL, FREEZES_PER_WEEK, plural } from '../lib/streak'
import { streak } from '../lib/today'

defineProps<{ compact?: boolean }>()

const labels = ['L', 'M', 'M', 'J', 'V', 'S', 'D']
</script>

<template>
  <div class="streak" :class="{ compact }">
    <div class="streak-main">
      <span class="flame" :class="{ off: !streak.todayDone }" aria-hidden="true">🔥</span>
      <div>
        <strong>{{ streak.count }} {{ plural(streak.count, 'jour') }} de suite</strong>
        <span v-if="streak.todayDone" class="muted small">Objectif du jour atteint&nbsp;!</span>
        <span v-else class="muted small">Aujourd'hui&nbsp;: {{ streak.todayCount }} / {{ DAILY_GOAL }} exercices ou traductions</span>
      </div>
    </div>
    <template v-if="!compact">
      <ol class="week" aria-label="Cette semaine">
        <li v-for="(d, i) in streak.week" :key="d.key" :class="d.state" :title="d.key">
          <span class="dot">{{ d.state === 'done' ? '✓' : d.state === 'frozen' ? '❄' : '' }}</span>
          <span class="day">{{ labels[i] }}</span>
        </li>
      </ol>
      <p class="muted small freeze">
        ❄ Série gelée&nbsp;: {{ streak.freezesUsedThisWeek }} / {{ FREEZES_PER_WEEK }} jours de pause utilisés cette semaine
      </p>
    </template>
  </div>
</template>
