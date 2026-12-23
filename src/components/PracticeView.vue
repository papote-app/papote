<script setup lang="ts">
import { computed, ref } from 'vue'
import type { GapCheck, LoadedExercise } from '../types'
import { exercisesByTopic, findRule, topics } from '../lib/content'
import { buildPool, pickExercise, ruleKey } from '../lib/scheduler'
import { progress, recordAnswer, ruleText } from '../lib/store'
import { COMPOUND_RULES, ruleToReview } from '../lib/checker'
import { clearSession, loadSession, saveSession } from '../lib/session'
import ExerciseCard from './ExerciseCard.vue'
import StreakCard from './StreakCard.vue'

const emit = defineEmits<{ exit: [] }>()

const size = ref(progress.settings.sessionSize)
const pool = buildPool(topics, exercisesByTopic, progress)
const current = ref<LoadedExercise | undefined>()
const values = ref<string[]>([])
const checks = ref<GapCheck[] | null>(null)
const revealed = ref(false)
const round = ref(0)
const done = ref(0)
const shown = ref(0)
const gapsTotal = ref(0)
const gapsCorrect = ref(0)
const missed = ref<Record<string, number>>({})
const finished = ref(false)

function save() {
  if (!current.value) return clearSession()
  saveSession({
    size: size.value,
    exercise: current.value.id,
    done: done.value,
    shown: shown.value,
    gapsTotal: gapsTotal.value,
    gapsCorrect: gapsCorrect.value,
    missed: missed.value,
    values: values.value,
    checks: checks.value,
    revealed: revealed.value,
  })
}

function start() {
  size.value = progress.settings.sessionSize
  done.value = 0
  shown.value = 0
  gapsTotal.value = 0
  gapsCorrect.value = 0
  missed.value = {}
  finished.value = false
  next()
}

function resume() {
  const s = loadSession()
  if (!s) return start()
  size.value = s.size
  done.value = s.done
  shown.value = s.shown
  gapsTotal.value = s.gapsTotal
  gapsCorrect.value = s.gapsCorrect
  missed.value = s.missed
  const ex = Object.values(exercisesByTopic).flat().find((e) => e.id === s.exercise)
  if (ex && ex.gaps.length === s.values.length) {
    current.value = ex
    values.value = s.values
    checks.value = s.checks
    revealed.value = s.revealed ?? false
  } else if (s.checks) next()
  else pick()
}

function onTyped(typed: string[]) {
  values.value = typed
  save()
}

function onReveal() {
  revealed.value = true
  save()
}

function onAnswered(answered: GapCheck[]) {
  const ex = current.value
  if (!ex) return
  recordAnswer(ex, answered, revealed.value)
  checks.value = answered
  done.value++
  gapsTotal.value += answered.length
  gapsCorrect.value += answered.filter((c) => c.result === 'correct').length
  answered.forEach((c, i) => {
    if (c.result === 'correct') return
    const key = ruleKey(ex.topic, ruleToReview(values.value[i], ex.gaps[i], c))
    missed.value[key] = (missed.value[key] ?? 0) + 1
  })
  save()
}

function next() {
  if (done.value >= size.value) {
    finished.value = true
    clearSession()
    return
  }
  shown.value++
  pick()
}

function pick() {
  current.value = pickExercise(pool, progress, Date.now())
  values.value = current.value?.gaps.map(() => '') ?? []
  checks.value = null
  revealed.value = false
  round.value++
  save()
}

const missedList = computed(() =>
  Object.entries(missed.value)
    .sort((a, b) => b[1] - a[1])
    .map(([key, count]) => {
      const [topic, rule] = key.split(':')
      return { key, count, label: ruleText((COMPOUND_RULES[rule] ?? findRule(topic, rule))?.label) || rule }
    }),
)

resume()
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
      :initial-values="values"
      :initial-checks="checks"
      :revealed="revealed"
      @typed="onTyped"
      @reveal="onReveal"
      @answered="onAnswered"
      @next="next"
    />
    <p v-else>Aucun exercice pour les thèmes choisis.</p>
  </section>
</template>
