<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { GapCheck, LoadedExercise } from '../types'
import { exercisesByTopic, findRule, topics } from '../lib/content'
import {
  buildPool, copyScope, DRILL_SIZE, drillCandidates, drillRules, pickDrill, pickExercise, ruleKey, type Scope,
} from '../lib/scheduler'
import { progress, recordAnswer, ruleText } from '../lib/store'
import { COMPOUND_RULES, ruleToReview } from '../lib/checker'
import { clearPracticeSession, loadSession, saveSession, type Answered, type DrillItem } from '../lib/session'
import ExerciseCard from './ExerciseCard.vue'
import StreakCard from './StreakCard.vue'

const emit = defineEmits<{ exit: [] }>()

const size = ref(progress.settings.sessionSize)
const scope = ref<Scope>(copyScope(progress))
const pool = computed(() => buildPool(topics, exercisesByTopic, scope.value))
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
const previous = ref<Answered>()
const reviewing = ref(false)
const queue = ref<DrillItem[]>([])
const drill = ref<string>()

function findExercise(id: string, gaps?: number) {
  const ex = Object.values(exercisesByTopic).flat().find((e) => e.id === id)
  return gaps === undefined || ex?.gaps.length === gaps ? ex : undefined
}

function save() {
  if (!current.value) return clearPracticeSession()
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
    scope: scope.value,
    previous: previous.value,
    queue: queue.value,
    drill: drill.value,
  })
}

function start() {
  scope.value = copyScope(progress)
  size.value = progress.settings.sessionSize
  done.value = 0
  shown.value = 1
  gapsTotal.value = 0
  gapsCorrect.value = 0
  missed.value = {}
  finished.value = false
  previous.value = undefined
  queue.value = []
  pick()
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
  if (s.scope) scope.value = s.scope
  previous.value = s.previous
  queue.value = s.queue ?? []
  const ex = findExercise(s.exercise, s.values.length)
  if (ex) {
    current.value = ex
    values.value = s.values
    checks.value = s.checks
    revealed.value = s.revealed ?? false
    drill.value = s.drill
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
  recordAnswer(ex, answered, revealed.value, Date.now(), drill.value)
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
  if (current.value && checks.value) {
    previous.value = { exercise: current.value.id, values: values.value, checks: checks.value, revealed: revealed.value }
  }
  if (done.value >= size.value) {
    finished.value = true
    clearPracticeSession()
    return
  }
  shown.value++
  pick()
}

function pick() {
  const item = queue.value.shift()
  const drilled = item && findExercise(item.exercise)
  drill.value = drilled && item.rule
  current.value = drilled ?? pickExercise(pool.value, progress, Date.now())
  values.value = current.value?.gaps.map(() => '') ?? []
  checks.value = null
  revealed.value = false
  round.value++
  save()
}

const candidates = (ex: LoadedExercise, rule: string) =>
  drillCandidates(exercisesByTopic[ex.topic] ?? [], rule, [ex.id, ...queue.value.map((q) => q.exercise)])

const drills = computed(() => {
  const ex = current.value
  if (!ex || !checks.value) return []
  return drillRules(ex, values.value, checks.value)
    .map((rule) => ({ rule, count: Math.min(DRILL_SIZE, candidates(ex, rule).length) }))
    .filter((d) => d.count > 0)
})

function startDrill(rule: string) {
  if (!current.value) return
  const picked = pickDrill(candidates(current.value, rule), progress, Date.now())
  queue.value.unshift(...picked.map((ex) => ({ exercise: ex.id, rule })))
  size.value += picked.length
  next()
}

const reviewed = computed(() => previous.value && findExercise(previous.value.exercise, previous.value.values.length))

function review() {
  reviewing.value = true
  nextTick(() => window.scrollTo(0, 0))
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
      <button v-if="reviewed && !reviewing" class="ghost" @click="review">Précédent</button>
      <span class="muted">{{ shown }} / {{ size }}</span>
    </div>
    <div class="session-progress" aria-hidden="true">
      <div :style="{ width: `${(done / size) * 100}%` }" />
    </div>

    <template v-if="reviewing && reviewed && previous">
      <p class="muted review-note">Exercice précédent, en lecture seule</p>
      <ExerciseCard
        :exercise="reviewed"
        :initial-values="previous.values"
        :initial-checks="previous.checks"
        :revealed="previous.revealed ?? false"
        :next-label="finished ? 'Retour au bilan' : 'Retour à l\'exercice'"
        @next="reviewing = false"
      />
    </template>
    <article v-else-if="finished" class="card summary">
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
      :drills="drills"
      @typed="onTyped"
      @reveal="onReveal"
      @answered="onAnswered"
      @next="next"
      @drill="startDrill"
    />
    <p v-else>Aucun exercice pour les thèmes choisis.</p>
  </section>
</template>
