<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import {
  clearTranslationSession, loadTranslationSession, saveTranslationSession, TRANSLATIONS_PER_PACKET,
} from '../lib/session'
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
const finished = ref(false)
const input = ref<HTMLInputElement | HTMLTextAreaElement>()
const overflows = ref(false)
const nextBtn = ref<HTMLButtonElement>()

const position = computed(() => percents.value.length - (checked.value ? 1 : 0))
const current = computed(() => byId.get(ids.value[position.value]))
const result = computed(() => (checked.value && current.value ? evaluate(value.value, current.value) : null))
const others = computed(() => (result.value && current.value ? otherSolutions(current.value, result.value.solution) : []))
const problems = computed(() => result.value?.units.filter((u) => u.earned < u.max) ?? [])
const average = computed(() => Math.round(percents.value.reduce((a, b) => a + b, 0) / (percents.value.length || 1)))

const level = (u: UnitResult) => (u.earned === u.max ? 'ok' : u.earned > 0 ? 'half' : 'wrong')
const points = (n: number) => n.toLocaleString('fr-FR')

function save() {
  saveTranslationSession({ ids: ids.value, percents: percents.value, value: value.value, checked: checked.value })
}

function focusInput() {
  nextTick(() => input.value?.focus())
}

function start() {
  ids.value = pickTranslations(progress.exercises, TRANSLATIONS_PER_PACKET)
  percents.value = []
  value.value = ''
  checked.value = false
  finished.value = false
  save()
  focusInput()
}

function check() {
  if (checked.value || !current.value) return
  const evaluation = evaluate(value.value, current.value)
  recordTranslation(current.value.id, evaluation.rules)
  percents.value.push(evaluation.percent)
  checked.value = true
  save()
  nextTick(() => nextBtn.value?.focus())
}

function next() {
  if (percents.value.length >= ids.value.length) {
    finished.value = true
    clearTranslationSession()
    return
  }
  value.value = ''
  checked.value = false
  save()
  focusInput()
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
} else start()

watch(value, () => {
  if (!checked.value && !finished.value) save()
}, { flush: 'sync' })
// A single-line input scrolls, so show the whole sentence below it.
function measure() {
  const el = input.value
  overflows.value = isAndroid && !!el && el.scrollWidth > el.clientWidth
}
watch([value, input], measure, { flush: 'post' })
onMounted(() => (checked.value ? nextBtn.value?.focus() : input.value?.focus()))
</script>

<template>
  <section class="practice">
    <div class="session-bar">
      <button class="ghost" @click="emit('exit')">← Thèmes</button>
      <span class="muted">{{ Math.min(position + 1, ids.length) }} / {{ ids.length }}</span>
    </div>
    <div class="session-progress" aria-hidden="true">
      <div :style="{ width: `${(percents.length / ids.length) * 100}%` }" />
    </div>

    <article v-if="finished" class="card summary">
      <h2>Traductions terminées&nbsp;!</h2>
      <p class="score">{{ average }}&nbsp;% en moyenne</p>
      <StreakCard compact />
      <div class="actions">
        <button type="button" class="ghost" @click="emit('exit')">Thèmes</button>
        <button type="button" class="primary" @click="start">Encore {{ TRANSLATIONS_PER_PACKET }} phrases</button>
      </div>
    </article>

    <article v-else-if="current" class="card">
      <p class="source" lang="de">{{ current.source }}</p>
      <input
        v-if="isAndroid"
        ref="input"
        v-model="value"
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
        :readonly="checked"
        @keydown.enter.prevent="checked ? next() : check()"
      />
      <textarea
        v-else
        ref="input"
        v-model="value"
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
        :readonly="checked"
        @keydown.enter.prevent="checked ? next() : check()"
      />
      <p v-if="overflows" class="typed-preview" aria-hidden="true">{{ value }}</p>
      <AccentBar v-if="!checked" @insert="insert" />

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
        <button v-if="!checked" type="button" class="primary" @click="check">Vérifier</button>
        <button v-else ref="nextBtn" type="button" class="primary" @click="next">Suivant ↵</button>
      </div>
    </article>
  </section>
</template>
