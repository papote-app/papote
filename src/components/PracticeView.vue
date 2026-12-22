<script setup lang="ts">
import { computed, ref } from 'vue'
import type { GapCheck, LoadedExercise } from '../types'
import { exercisesByTopic, findRule, topics } from '../lib/content'
import { buildPool, pickExercise, ruleKey } from '../lib/scheduler'
import { progress, recordAnswer, ruleText } from '../lib/store'
import ExerciseCard from './ExerciseCard.vue'
import StreakCard from './StreakCard.vue'

const emit = defineEmits<{ exit: [] }>()

const size = progress.settings.sessionSize
const pool = buildPool(topics, exercisesByTopic, progress)
const current = ref<LoadedExercise | undefined>()
const round = ref(0)
const done = ref(0)
const shown = ref(0)
const gapsTotal = ref(0)
const gapsCorrect = ref(0)
const missed = ref<Record<string, number>>({})
const finished = ref(false)

function start() {
  done.value = 0
  shown.value = 0
  gapsTotal.value = 0
  gapsCorrect.value = 0
  missed.value = {}
  finished.value = false
  next()
}

function onAnswered(checks: GapCheck[]) {
  const ex = current.value
  if (!ex) return
  recordAnswer(ex, checks)
  done.value++
  gapsTotal.value += checks.length
  gapsCorrect.value += checks.filter((c) => c.result === 'correct').length
  checks.forEach((c, i) => {
    if (c.result === 'correct') return
    const key = ruleKey(ex.topic, c.trap?.rule ?? ex.gaps[i].rule)
    missed.value[key] = (missed.value[key] ?? 0) + 1
  })
}

function next() {
  if (done.value >= size) {
    finished.value = true
    return
  }
  current.value = pickExercise(pool, progress, Date.now())
  round.value++
  shown.value++
}

const missedList = computed(() =>
  Object.entries(missed.value)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => {
      const [topic, rule] = key.split(':')
      return { key, count, label: ruleText(findRule(topic, rule)?.label) || rule }
    }),
)

start()
</script>

<template>
  <section class="practice">
    <div class="session-bar">
      <button class="ghost" @click="emit('exit')">← Thèmes</button>
      <span class="muted">{{ shown }} / {{ size }}</span>
    </div>
    <div class="session-progress" aria-hidden="true">
      <div :style="{ width: `${(done / size) * 100}%` }" />
    </div>

    <article v-if="finished" class="card summary">
      <h2>Paquet terminé&nbsp;!</h2>
      <div class="tally">
        <div class="right"><strong>{{ gapsCorrect }}</strong><span>réponses justes</span></div>
        <div class="wrong"><strong>{{ gapsTotal - gapsCorrect }}</strong><span>réponses fausses</span></div>
      </div>
      <template v-if="missedList.length">
        <p class="muted">À revoir&nbsp;:</p>
        <ul class="missed">
          <li v-for="m in missedList" :key="m.key">
            <span>{{ m.label }}</span>
            <span class="muted">{{ m.count }}×</span>
          </li>
        </ul>
      </template>
      <p v-else class="ok">Sans faute, bravo&nbsp;!</p>
      <StreakCard compact />
      <div class="actions">
        <button type="button" class="ghost" @click="emit('exit')">Thèmes</button>
        <button type="button" class="primary" @click="start">Nouveau paquet</button>
      </div>
    </article>
    <ExerciseCard
      v-else-if="current"
      :key="`${current.id}-${round}`"
      :exercise="current"
      @answered="onAnswered"
      @next="next"
    />
    <p v-else>Aucun exercice pour les thèmes choisis.</p>
  </section>
</template>
