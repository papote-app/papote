<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { GapCheck, LoadedExercise } from '../types'
import { exercisesByTopic, findExercise, findRule, topics } from '../lib/content'
import {
  buildDrill, buildPool, copyScope, drillRules, isTranslationTurn, pickExercise, pickMissed,
  ruleKey, TRANSLATION_TOPIC, type Scope,
} from '../lib/scheduler'
import { progress, recordAnswer, recordTranslation, ruleText } from '../lib/store'
import { COMPOUND_RULES, ruleToReview } from '../lib/checker'
import { findTranslation, pickTranslations, translations, type Evaluation, type Translation } from '../lib/translate'
import { clearSession, loadSession, saveSession, type Answered, type DrillItem } from '../lib/session'
import ExerciseCard from './ExerciseCard.vue'
import StreakCard from './StreakCard.vue'
import TranslationCard from './TranslationCard.vue'

const props = defineProps<{ only?: string }>()
const emit = defineEmits<{ exit: [] }>()

const size = ref(progress.settings.sessionSize)
const scope = ref<Scope>(copyScope(progress))
const only = ref(props.only)
const pool = computed(() => buildPool(topics, exercisesByTopic, scope.value))
const current = ref<LoadedExercise | undefined>()
const sentence = ref<Translation | undefined>()
const currentId = computed(() => (sentence.value ?? current.value)?.id)
const values = ref<string[]>([])
const checks = ref<GapCheck[] | null>(null)
const partial = ref<(GapCheck | null)[]>()
const revealed = ref(false)
const round = ref(0)
const done = ref(0)
const shown = ref(0)
const gapsTotal = ref(0)
const gapsCorrect = ref(0)
const missed = ref<Record<string, number>>({})
const percents = ref<number[]>([])
const finished = ref(false)
const history = ref<Answered[]>([])
const reviewAt = ref<number>()
const queue = ref<DrillItem[]>([])
const drill = ref<string>()

function findFitting(id: string, gaps: number) {
  const ex = findExercise(id)
  return ex?.gaps.length === gaps ? ex : undefined
}

function save() {
  if (!currentId.value) return clearSession()
  saveSession({
    size: size.value,
    exercise: currentId.value,
    done: done.value,
    shown: shown.value,
    gapsTotal: gapsTotal.value,
    gapsCorrect: gapsCorrect.value,
    missed: missed.value,
    values: values.value,
    checks: checks.value,
    partial: partial.value,
    revealed: revealed.value,
    scope: scope.value,
    history: history.value,
    queue: queue.value,
    drill: drill.value,
    only: only.value,
    percents: percents.value,
  })
}

function start() {
  scope.value = copyScope(only.value ? { ...progress, selectedTopics: [only.value] } : progress)
  size.value = progress.settings.sessionSize
  done.value = 0
  shown.value = 1
  gapsTotal.value = 0
  gapsCorrect.value = 0
  missed.value = {}
  percents.value = []
  finished.value = false
  history.value = []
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
  history.value = (s.history ?? (s.previous ? [s.previous] : [])).filter(
    (a) => findFitting(a.exercise, a.values.length) || findTranslation(a.exercise),
  )
  queue.value = s.queue ?? []
  only.value = s.only
  percents.value = s.percents ?? []
  const ex = findFitting(s.exercise, s.values.length)
  const translation = findTranslation(s.exercise)
  if (ex || translation) {
    current.value = ex
    sentence.value = translation
    values.value = s.values
    checks.value = s.checks
    partial.value = s.partial
    revealed.value = s.revealed ?? false
    drill.value = s.drill
  } else if (s.checks) next()
  else pick()
}

function onTyped(typed: string[]) {
  values.value = typed
  save()
}

function onChecked(results: (GapCheck | null)[]) {
  partial.value = results
  save()
}

function onReveal() {
  revealed.value = true
  save()
}

function onAnswered(results: GapCheck[]) {
  const ex = current.value
  if (!ex) return
  recordAnswer(ex, results, revealed.value, Date.now(), drill.value)
  checks.value = results
  partial.value = undefined
  done.value++
  gapsTotal.value += results.length
  gapsCorrect.value += results.filter((c) => c.result === 'correct').length
  results.forEach((c, i) => {
    if (c.result === 'correct') return
    const key = ruleKey(ex.topic, ruleToReview(values.value[i], ex.gaps[i], c))
    missed.value[key] = (missed.value[key] ?? 0) + 1
  })
  save()
}

function onTranslated(evaluation: Evaluation) {
  if (!sentence.value) return
  recordTranslation(sentence.value.id, evaluation.rules, evaluation.percent)
  checks.value = [{ result: evaluation.percent === 100 ? 'correct' : 'wrong' }]
  done.value++
  percents.value.push(evaluation.percent)
  save()
}

function next() {
  if (currentId.value && checks.value) {
    history.value.push({ exercise: currentId.value, values: values.value, checks: checks.value, revealed: revealed.value })
  }
  if (done.value >= size.value) {
    finished.value = true
    clearSession()
    return
  }
  shown.value++
  pick()
}

function pickId(): string | undefined {
  const sentences = scope.value.selectedTopics.includes(TRANSLATION_TOPIC) ? translations.map((t) => t.id) : []
  const missedId = pickMissed(pool.value, sentences, progress)
  if (missedId) return missedId
  if (isTranslationTurn(scope.value, pool.value.length)) return pickTranslations(progress.exercises, 1)[0]
  return pickExercise(pool.value, progress, Date.now())?.id
}

function pick() {
  const item = queue.value.shift()
  const drilled = item && findExercise(item.exercise)
  drill.value = drilled && item.rule
  const id = drilled ? drilled.id : pickId()
  sentence.value = id ? findTranslation(id) : undefined
  current.value = id ? findExercise(id) : undefined
  values.value = sentence.value ? [''] : (current.value?.gaps.map(() => '') ?? [])
  checks.value = null
  partial.value = undefined
  revealed.value = false
  round.value++
  save()
}

const contrastOf = (topic: string, rule: string) => findRule(topic, rule)?.contrast ?? []

const drillFor = (ex: LoadedExercise, rule: string) =>
  buildDrill(
    exercisesByTopic[ex.topic] ?? [],
    rule,
    contrastOf(ex.topic, rule),
    [ex.id, ...queue.value.map((q) => q.exercise)],
    progress,
    Date.now(),
  )

const drills = computed(() => {
  const ex = current.value
  if (!ex || !checks.value) return []
  return drillRules(ex, values.value, checks.value)
    .map((rule) => ({ rule, count: drillFor(ex, rule).length, mixed: contrastOf(ex.topic, rule).length > 0 }))
    .filter((d) => d.count > 0)
})

function startDrill(rule: string) {
  if (!current.value) return
  const picked = drillFor(current.value, rule)
  queue.value.unshift(...picked.map((ex) => ({ exercise: ex.id, rule })))
  size.value += picked.length
  next()
}

const answered = computed(() => (reviewAt.value === undefined ? undefined : history.value[reviewAt.value]))
const reviewed = computed(() => answered.value && findFitting(answered.value.exercise, answered.value.values.length))
const reviewedSentence = computed(() => answered.value && findTranslation(answered.value.exercise))
const position = computed(() => {
  if (reviewAt.value === undefined) return shown.value
  const last = finished.value ? shown.value : shown.value - 1
  return last - (history.value.length - 1 - reviewAt.value)
})
const reviewLabel = computed(() => (finished.value ? 'Retour au bilan' : "Retour à l'exercice"))
const average = computed(() => Math.round(percents.value.reduce((a, b) => a + b, 0) / percents.value.length))
const flawless = computed(() => !missedList.value.length && percents.value.every((p) => p === 100))

function browse(step: 1 | -1) {
  const at = (reviewAt.value ?? history.value.length) + step
  reviewAt.value = at < history.value.length ? Math.max(0, at) : undefined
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
      <div class="session-nav">
        <button
          v-if="history.length"
          type="button"
          class="ghost"
          aria-label="Exercice précédent"
          :disabled="reviewAt === 0"
          @click="browse(-1)"
        >
          ‹
        </button>
        <span class="muted">{{ position }} / {{ size }}</span>
        <button
          v-if="history.length"
          type="button"
          class="ghost"
          aria-label="Exercice suivant"
          :disabled="reviewAt === undefined"
          @click="browse(1)"
        >
          ›
        </button>
      </div>
    </div>
    <div class="session-progress" aria-hidden="true">
      <div :style="{ width: `${(done / size) * 100}%` }" />
    </div>

    <template v-if="answered">
      <p class="muted review-note">Exercice déjà fait, en lecture seule</p>
      <TranslationCard
        v-if="reviewedSentence"
        :key="`t${reviewAt}`"
        :translation="reviewedSentence"
        :initial-value="answered.values[0]"
        initial-checked
        :next-label="reviewLabel"
        @next="reviewAt = undefined"
      />
      <ExerciseCard
        v-else-if="reviewed"
        :key="`e${reviewAt}`"
        :exercise="reviewed"
        :initial-values="answered.values"
        :initial-checks="answered.checks"
        :revealed="answered.revealed ?? false"
        :next-label="reviewLabel"
        @next="reviewAt = undefined"
      />
    </template>
    <article v-else-if="finished" class="card summary">
      <h2>Paquet terminé&nbsp;!</h2>
      <div v-if="gapsTotal" class="tally">
        <div class="right"><strong>{{ gapsCorrect }}</strong><span>réponses justes</span></div>
        <div class="wrong"><strong>{{ gapsTotal - gapsCorrect }}</strong><span>réponses fausses</span></div>
      </div>
      <p v-if="percents.length" class="score">Traductions&nbsp;: {{ average }}&nbsp;% en moyenne</p>
      <template v-if="missedList.length">
        <p class="muted">À revoir&nbsp;:</p>
        <ul class="missed">
          <li v-for="m in missedList" :key="m.key">
            <span>{{ m.label }}</span>
            <span class="muted">{{ m.count }}×</span>
          </li>
        </ul>
      </template>
      <p v-else-if="flawless" class="ok">Sans faute, bravo&nbsp;!</p>
      <StreakCard compact />
      <div class="actions">
        <button type="button" class="ghost" @click="emit('exit')">Thèmes</button>
        <button type="button" class="primary" @click="start">Nouveau paquet</button>
      </div>
    </article>
    <TranslationCard
      v-else-if="sentence"
      :key="`${sentence.id}-${round}`"
      :translation="sentence"
      :initial-value="values[0]"
      :initial-checked="!!checks"
      @typed="onTyped([$event])"
      @answered="onTranslated"
      @next="next"
    />
    <ExerciseCard
      v-else-if="current"
      :key="`${current.id}-${round}`"
      :exercise="current"
      :initial-values="values"
      :initial-checks="checks ?? partial ?? null"
      :revealed="revealed"
      :drills="drills"
      @typed="onTyped"
      @reveal="onReveal"
      @checked="onChecked"
      @answered="onAnswered"
      @next="next"
      @drill="startDrill"
    />
    <p v-else>Aucun exercice pour les thèmes choisis.</p>
  </section>
</template>
