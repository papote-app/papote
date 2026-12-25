<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { isAndroid, vNoSuggestions } from '../lib/keyboard'
import { evaluate, otherSolutions, type Evaluation, type Translation, type UnitResult } from '../lib/translate'
import AccentBar from './AccentBar.vue'

const props = defineProps<{
  translation: Translation
  initialValue?: string
  initialChecked?: boolean
  nextLabel?: string
}>()
const emit = defineEmits<{ typed: [value: string]; answered: [evaluation: Evaluation]; next: [] }>()

const value = ref(props.initialValue ?? '')
const checked = ref(props.initialChecked ?? false)
const input = ref<HTMLInputElement | HTMLTextAreaElement>()
const overflows = ref(false)
const nextBtn = ref<HTMLButtonElement>()

const result = computed(() => (checked.value ? evaluate(value.value, props.translation) : null))
const others = computed(() => (result.value ? otherSolutions(props.translation, result.value.solution) : []))
const problems = computed(() => result.value?.units.filter((u) => u.earned < u.max) ?? [])

const level = (u: UnitResult) => (u.earned === u.max ? 'ok' : u.earned > 0 ? 'half' : 'wrong')
const points = (n: number) => n.toLocaleString('fr-FR')

function check() {
  if (checked.value) return
  checked.value = true
  emit('answered', result.value!)
  nextTick(() => nextBtn.value?.focus())
}

function submit() {
  if (checked.value) emit('next')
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

watch(value, (v) => emit('typed', v), { flush: 'sync' })
// A single-line input scrolls, so show the whole sentence below it.
function measure() {
  const el = input.value
  overflows.value = isAndroid && !!el && el.scrollWidth > el.clientWidth
}
watch([value, input], measure, { flush: 'post' })
onMounted(() => (checked.value ? nextBtn.value?.focus({ preventScroll: !!props.nextLabel }) : input.value?.focus()))
</script>

<template>
  <article class="card">
    <p class="source" lang="de">{{ translation.source }}</p>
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
      @keydown.enter.prevent="submit"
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
      @keydown.enter.prevent="submit"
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
      <button v-else ref="nextBtn" type="button" class="primary" @click="emit('next')">{{ nextLabel ?? 'Suivant ↵' }}</button>
    </div>
  </article>
</template>
