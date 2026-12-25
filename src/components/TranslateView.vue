<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { clearTranslationSession, loadTranslationSession, saveTranslationSession } from '../lib/session'
import { isAndroid, vNoSuggestions } from '../lib/keyboard'
import { progress, recordTranslation } from '../lib/store'
import { evaluate, otherSolutions, pickTranslations, translations, type UnitResult } from '../lib/translate'
import AccentBar from './AccentBar.vue'
import StreakCard from './StreakCard.vue'

const emit = defineEmits<{ exit: [] }>()

const byId = new Map(translations.map((t) => [t.id, t]))
const ids = ref<string[]>([])
const percents = ref<number[]>([])
const value = ref('')
const checked = ref(false)
const previous = ref<string>()
const reviewing = ref(false)
const finished = ref(false)
const input = ref<HTMLInputElement | HTMLTextAreaElement>()
const overflows = ref(false)
const nextBtn = ref<HTMLButtonElement>()

const position = computed(() => percents.value.length - (checked.value ? 1 : 0))
const index = computed(() => position.value - (reviewing.value ? 1 : 0))
const current = computed(() => byId.get(ids.value[index.value]))
const typed = computed({
  get: () => (reviewing.value ? previous.value! : value.value),
  set: (v) => {
    if (!reviewing.value) value.value = v
  },
})
const answered = computed(() => checked.value || reviewing.value)
const result = computed(() => (answered.value && current.value ? evaluate(typed.value, current.value) : null))
const others = computed(() => (result.value && current.value ? otherSolutions(current.value, result.value.solution) : []))
const problems = computed(() => result.value?.units.filter((u) => u.earned < u.max) ?? [])
const average = computed(() => Math.round(percents.value.reduce((a, b) => a + b, 0) / (percents.value.length || 1)))

const level = (u: UnitResult) => (u.earned === u.max ? 'ok' : u.earned > 0 ? 'half' : 'wrong')
const points = (n: number) => n.toLocaleString('fr-FR')

function save() {
  saveTranslationSession({
    ids: ids.value, percents: percents.value, value: value.value, checked: checked.value, previous: previous.value,
  })
}

function focusInput() {
  nextTick(() => input.value?.focus())
}

function start() {
  ids.value = pickTranslations(progress.exercises, progress.settings.translationSize)
  percents.value = []
  value.value = ''
  checked.value = false
  previous.value = undefined
  finished.value = false
  save()
  focusInput()
}

function check() {
  if (answered.value || !current.value) return
  const evaluation = evaluate(value.value, current.value)
  recordTranslation(current.value.id, evaluation.rules)
  percents.value.push(evaluation.percent)
  checked.value = true
  save()
  nextTick(() => nextBtn.value?.focus())
}

function next() {
  previous.value = value.value
  value.value = ''
  checked.value = false
  if (percents.value.length >= ids.value.length) {
    finished.value = true
    clearTranslationSession()
    return
  }
  save()
  focusInput()
}

function review() {
  reviewing.value = true
  nextTick(() => {
    nextBtn.value?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  })
}

function resume() {
  reviewing.value = false
  nextTick(() => (nextBtn.value ?? input.value)?.focus())
}

function submit() {
  if (reviewing.value) resume()
  else if (checked.value) next()
  else check()
}

function insert(char: string) {
  const el = input.value
  const start = el?.selectionStart ?? value.value.length
  const end = el?.selectionEnd ?? value.value.length
  value.value = value.value.slice(0, start) + char + value.value.slice(end)
  nextTick(() => {
    el?.focus()
    el?.setSelectionRange(start + char.length, start + char.length)
  })
}

const saved = loadTranslationSession()
if (saved && saved.ids.every((id) => byId.has(id))) {
  ids.value = saved.ids
  percents.value = saved.percents
  value.value = saved.value
  checked.value = saved.checked
  previous.value = saved.previous
} else start()

watch(value, () => {
  if (!checked.value && !finished.value) save()
}, { flush: 'sync' })
// A single-line input scrolls, so show the whole sentence below it.
function measure() {
  const el = input.value
  overflows.value = isAndroid && !!el && el.scrollWidth > el.clientWidth
}
watch([typed, input], measure, { flush: 'post' })
onMounted(() => (checked.value ? nextBtn.value?.focus() : input.value?.focus()))
</script>

<template>
  <section class="practice">
    <div class="session-bar">
      <button class="ghost" @click="emit('exit')">← Thèmes</button>
      <span class="muted">{{ Math.min(index + 1, ids.length) }} / {{ ids.length }}</span>
    </div>
    <div class="session-progress" aria-hidden="true">
      <div :style="{ width: `${(percents.length / ids.length) * 100}%` }" />
    </div>

    <article v-if="finished && !reviewing" class="card summary">
      <h2>Traductions terminées&nbsp;!</h2>
      <p class="score">{{ average }}&nbsp;% en moyenne</p>
      <StreakCard compact />
      <div class="actions">
        <button type="button" class="ghost back" @click="review">← Précédent</button>
        <button type="button" class="ghost" @click="emit('exit')">Thèmes</button>
        <button type="button" class="primary" @click="start">Encore {{ progress.settings.translationSize }} phrases</button>
      </div>
    </article>

    <article v-else-if="current" class="card">
      <p class="source" lang="de">{{ current.source }}</p>
      <input
        v-if="isAndroid"
        ref="input"
        v-model="typed"
        v-no-suggestions
        type="text"
        class="translate-input"
        lang="fr"
        aria-label="Ta traduction en français"
        placeholder="Ta traduction en français"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        :readonly="answered"
        @keydown.enter.prevent="submit"
      />
      <textarea
        v-else
        ref="input"
        v-model="typed"
        class="translate-input"
        rows="3"
        lang="fr"
        aria-label="Ta traduction en français"
        placeholder="Ta traduction en français"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        :readonly="answered"
        @keydown.enter.prevent="submit"
      />
      <p v-if="overflows" class="typed-preview" aria-hidden="true">{{ typed }}</p>
      <AccentBar v-if="!answered" @insert="insert" />

      <div v-if="result" class="feedback">
        <p class="percent" :class="{ ok: result.percent === 100 }">
          {{ result.percent }}&nbsp;%<template v-if="result.percent === 100"> · Parfait&nbsp;!</template>
        </p>
        <template v-if="result.percent < 100">
          <p class="muted small">Traduction acceptée la plus proche&nbsp;:</p>
          <p class="solution-line">
            <span v-for="(u, i) in result.units" :key="i" :class="`part-${level(u)}`">{{ result.shown[i] }}</span>
          </p>
          <ul class="parts">
            <li v-for="(u, i) in problems" :key="i" :class="level(u)">
              <template v-if="u.given && u.note !== 'mauvaise place'"><s>{{ u.given }}</s> → </template><strong>{{ u.text }}</strong>
              · {{ u.note }} <span class="muted">({{ points(u.earned) }} / {{ points(u.max) }})</span>
            </li>
            <li v-if="result.extras.length">En trop&nbsp;: <s>{{ result.extras.join(' ') }}</s></li>
          </ul>
          <p v-if="problems.some((u) => u.note === 'non reconnu')" class="muted small">
            «&nbsp;Non reconnu&nbsp;» ne veut pas toujours dire faux&nbsp;: papote ne connaît pas tous les synonymes.
          </p>
        </template>
        <template v-if="others.length">
          <p class="muted small">Aussi accepté&nbsp;:</p>
          <ul class="other-solutions">
            <li v-for="s in others" :key="s">{{ s }}</li>
          </ul>
        </template>
      </div>

      <div class="actions">
        <button v-if="previous !== undefined && !reviewing" type="button" class="ghost back" @click="review">← Précédent</button>
        <button v-if="reviewing" ref="nextBtn" type="button" class="primary" @click="resume">Revenir</button>
        <button v-else-if="!checked" type="button" class="primary" @click="check">Vérifier</button>
        <button v-else ref="nextBtn" type="button" class="primary" @click="next">Suivant ↵</button>
      </div>
    </article>
  </section>
</template>
