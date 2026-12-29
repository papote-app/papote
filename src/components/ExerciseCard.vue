<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { GapCheck, LoadedExercise } from '../types'
import { exerciseNotes, findRule, gapHint, hasTenseChoice, parseText } from '../lib/content'
import { checkGap, COMPOUND_RULES, compoundMessage, diagnoseCompound, ruleToReview } from '../lib/checker'
import { ruleText } from '../lib/store'
import { frenchSpacing } from '../lib/typography'
import { vNoSuggestions } from '../lib/keyboard'
import AccentBar from './AccentBar.vue'
import LangToggle from './LangToggle.vue'

const props = defineProps<{
  exercise: LoadedExercise
  initialValues: string[]
  initialChecks: GapCheck[] | null
  revealed: boolean
  drills?: { rule: string; count: number; mixed: boolean }[]
  nextLabel?: string
}>()
const emit = defineEmits<{ typed: [values: string[]]; reveal: []; answered: [checks: GapCheck[]]; next: []; drill: [rule: string] }>()

const segments = computed(() => parseText(props.exercise.text))
const hints = computed(() => props.exercise.gaps.map((_, i) => gapHint(props.exercise, i, props.revealed)))
const notes = computed(() => exerciseNotes(props.exercise))
const tenseChoice = computed(() => props.exercise.gaps.some((_, i) => hasTenseChoice(props.exercise, i)))
const values = ref<string[]>([...props.initialValues])
const checks = ref<GapCheck[] | null>(props.initialChecks)
const results = computed(() => checks.value?.map((c) => c.result) ?? null)
const showTranslation = ref(false)
const inputs = ref<HTMLInputElement[]>([])
const active = ref(0)
const nextBtn = ref<HTMLButtonElement>()

function inputFor(index: number) {
  return inputs.value.find((el) => Number(el.dataset.gap) === index)
}

function focusGap(index: number) {
  inputFor(index)?.focus()
}

onMounted(() => nextTick(() => (checks.value ? nextBtn.value?.focus({ preventScroll: !!props.nextLabel }) : focusGap(0))))

watch(values, (v) => emit('typed', [...v]), { deep: true, flush: 'sync' })

function check() {
  if (checks.value) return
  checks.value = props.exercise.gaps.map((g, i) => checkGap(values.value[i], g))
  emit('answered', checks.value)
  // iOS keeps the keyboard open for a focused input that turns readonly, it would cover the explanation.
  nextTick(() => nextBtn.value?.focus())
}

function onEnter(index: number) {
  if (results.value) return emit('next')
  if (index < props.exercise.gaps.length - 1) focusGap(index + 1)
  else check()
}

function reveal() {
  emit('reveal')
  focusGap(active.value)
}

function insert(char: string) {
  if (results.value) return
  const i = active.value
  const el = inputFor(i)
  const v = values.value[i]
  const start = el?.selectionStart ?? v.length
  const end = el?.selectionEnd ?? v.length
  values.value[i] = v.slice(0, start) + char + v.slice(end)
  nextTick(() => {
    el?.focus()
    el?.setSelectionRange(start + char.length, start + char.length)
  })
}

const feedback = computed(() => {
  if (!checks.value) return []
  const seen = new Set<string>()
  return checks.value
    .map((c, i) => ({ result: c.result, rule: ruleToReview(values.value[i], props.exercise.gaps[i], c) }))
    .filter(({ result, rule }) => {
      if (result === 'correct' || seen.has(rule)) return false
      seen.add(rule)
      return true
    })
    .map(({ result, rule }) => ({ result, rule: COMPOUND_RULES[rule] ?? findRule(props.exercise.topic, rule) }))
})

const correctRules = computed(() => {
  if (!checks.value) return []
  const explained = new Set(feedback.value.map((f) => f.rule?.id))
  const ids = props.exercise.gaps.filter((_, i) => results.value?.[i] === 'correct').map((g) => g.rule)
  return [...new Set(ids)].filter((id) => !explained.has(id)).flatMap((id) => findRule(props.exercise.topic, id) ?? [])
})

const compoundMessages = computed(() => {
  if (!checks.value) return []
  const messages = checks.value.flatMap((c, i) => {
    const diagnosis = c.result === 'wrong' ? diagnoseCompound(values.value[i], props.exercise.gaps[i]) : undefined
    return diagnosis ? [frenchSpacing(compoundMessage(diagnosis))] : []
  })
  return [...new Set(messages)]
})

const allCorrect = computed(() => results.value?.every((r) => r === 'correct') ?? false)
const hasAccentIssue = computed(() => results.value?.includes('accent') ?? false)
const hasTrap = computed(() => results.value?.includes('trap') ?? false)
</script>

<template>
  <article class="card">
    <p class="sentence">
      <template v-for="(seg, si) in segments" :key="si">
        <span v-if="seg.kind === 'text'">{{ seg.value }}</span>
        <span v-else class="gap-wrap">
          <span class="gap-box">
            <span class="gap-size" aria-hidden="true">{{ values[seg.index] }}</span>
            <input
              ref="inputs"
              v-model="values[seg.index]"
              v-no-suggestions
              :data-gap="seg.index"
              class="gap"
              :class="results ? results[seg.index] : ''"
              :readonly="!!results"
              type="text"
              inputmode="text"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              spellcheck="false"
              :enterkeyhint="seg.index < exercise.gaps.length - 1 ? 'next' : 'done'"
              :aria-label="`Trou ${seg.index + 1}`"
              @focus="active = seg.index"
              @keydown.enter.prevent="onEnter(seg.index)"
            />
          </span>
          <span v-if="results && results[seg.index] !== 'correct'" class="solution">
            {{ exercise.gaps[seg.index].answers.join(' / ') }}
          </span>
        </span>
        <span v-if="seg.kind === 'gap' && hints[seg.index]" class="hint">({{ hints[seg.index] }})</span>
      </template>
    </p>
    <p v-if="revealed" class="tense-note">Temps affiché&nbsp;: seule la conjugaison compte.</p>
    <template v-else>
      <p v-for="n in notes" :key="n" class="tense-note">{{ n }}</p>
      <button v-if="tenseChoice && !results" type="button" class="reveal" @click="reveal">Afficher le temps</button>
    </template>

    <AccentBar v-if="!results" @insert="insert" />

    <p v-if="showTranslation || results" class="translation">{{ exercise.translation }}</p>

    <div v-if="results" class="feedback">
      <p v-if="allCorrect" class="ok">Parfait&nbsp;!</p>
      <p v-if="hasTrap" class="warn">Bonne forme, mais pas le bon temps. Ça compte comme une erreur.</p>
      <p v-if="hasAccentIssue" class="warn">Presque&nbsp;: seuls les accents sont faux. Ça compte quand même comme une erreur.</p>
      <p v-for="m in compoundMessages" :key="m" class="warn">{{ m }}</p>
      <LangToggle />
      <div v-for="(f, i) in feedback" :key="i" class="rule" :class="f.result">
        <strong>{{ ruleText(f.rule?.label) || '?' }}</strong>
        <p>{{ ruleText(f.rule?.explanation) }}</p>
      </div>
      <details v-for="r in correctRules" :key="r.id" class="rule correct">
        <summary>{{ ruleText(r.label) }}</summary>
        <p>{{ ruleText(r.explanation) }}</p>
      </details>
    </div>

    <div v-if="results && drills?.length" class="drills">
      <button v-for="d in drills" :key="d.rule" type="button" @click="emit('drill', d.rule)">
        Encore {{ d.count }} {{ d.count === 1 ? 'phrase' : 'phrases' }}{{ d.mixed ? ' mélangées' : '' }}&nbsp;:
        {{ ruleText(findRule(exercise.topic, d.rule)?.label) || d.rule }}
      </button>
    </div>

    <div class="actions">
      <template v-if="!results">
        <button type="button" class="ghost" @click="showTranslation = !showTranslation">
          {{ showTranslation ? 'Masquer la traduction' : 'Traduction' }}
        </button>
        <button type="button" class="primary" @click="check">Vérifier</button>
      </template>
      <button v-else ref="nextBtn" type="button" class="primary" @click="emit('next')">{{ nextLabel ?? 'Suivant ↵' }}</button>
    </div>
  </article>
</template>
