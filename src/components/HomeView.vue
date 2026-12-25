<script setup lang="ts">
import { computed } from 'vue'
import type { Topic } from '../types'
import { exercisesByTopic, topics } from '../lib/content'
import { progress } from '../lib/store'
import { buildPool, matchesFilters, ruleKey, selectedOptions, TRANSLATION_TOPIC } from '../lib/scheduler'
import { MAX_BOX } from '../lib/srs'
import { translations } from '../lib/translate'
import { loadSession } from '../lib/session'
import StreakCard from './StreakCard.vue'

const emit = defineEmits<{ start: [only?: string]; resume: [] }>()
const sizes = [5, 10, 20, 30, 50]
const packet = loadSession()

function toggleTopic(id: string) {
  const i = progress.selectedTopics.indexOf(id)
  if (i === -1) progress.selectedTopics.push(id)
  else progress.selectedTopics.splice(i, 1)
}

function toggleOption(topic: Topic, filterId: string, optionId: string) {
  const current = selectedOptions(topic, filterId, progress)
  const next = current.includes(optionId) ? current.filter((o) => o !== optionId) : [...current, optionId]
  progress.settings.filters[topic.id] = { ...progress.settings.filters[topic.id], [filterId]: next }
}

function stats(topic: Topic) {
  const now = Date.now()
  let due = 0
  let mastered = 0
  for (const r of topic.rules) {
    const s = progress.rules[ruleKey(topic.id, r.id)]
    if (!s || s.due <= now) due++
    if (s && s.box >= MAX_BOX - 1) mastered++
  }
  const available = (exercisesByTopic[topic.id] ?? []).filter((ex) => matchesFilters(ex, topic, progress)).length
  return { due, mastered, total: topic.rules.length, available }
}

const isSelected = (id: string) => progress.selectedTopics.includes(id)
const translated = computed(() => translations.filter((t) => progress.exercises[t.id]?.seen).length)
const isEmpty = computed(
  () => !isSelected(TRANSLATION_TOPIC) && buildPool(topics, exercisesByTopic, progress).length === 0,
)
</script>

<template>
  <section class="home">
    <StreakCard />
    <div v-if="packet" class="resume">
      <button type="button" @click="emit('resume')">
        <strong>Continuer le paquet</strong>
        <span class="muted">{{ packet.shown }} / {{ packet.size }}</span>
      </button>
    </div>
    <h1>On révise quoi aujourd'hui&nbsp;?</h1>
    <ul class="topics">
      <li v-for="t in topics" :key="t.id" class="topic" :class="{ selected: isSelected(t.id) }">
        <label class="topic-head">
          <input type="checkbox" :checked="isSelected(t.id)" @change="toggleTopic(t.id)" />
          <span class="topic-body">
            <strong>{{ t.title }}</strong>
            <span class="muted">{{ t.description }}</span>
            <span class="topic-stats">
              {{ stats(t).available }} phrases · {{ stats(t).due }} règles sur {{ stats(t).total }} à réviser ·
              {{ stats(t).mastered }} maîtrisées
            </span>
          </span>
        </label>
        <div v-if="t.filters?.length && isSelected(t.id)" class="filters">
          <div v-for="f in t.filters" :key="f.id" class="filter">
            <span class="filter-label">{{ f.label }}</span>
            <div class="chips">
              <button
                v-for="o in f.options"
                :key="o.id"
                type="button"
                class="chip small-chip"
                :class="{ on: selectedOptions(t, f.id, progress).includes(o.id) }"
                :aria-pressed="selectedOptions(t, f.id, progress).includes(o.id)"
                @click="toggleOption(t, f.id, o.id)"
              >
                {{ o.label }}
              </button>
            </div>
          </div>
        </div>
        <button
          type="button"
          class="chip small-chip only"
          :disabled="stats(t).available === 0"
          :aria-label="`Seulement ce thème : ${t.title}`"
          @click="emit('start', t.id)"
        >
          Seulement ce thème →
        </button>
      </li>
      <li class="topic" :class="{ selected: isSelected(TRANSLATION_TOPIC) }">
        <label class="topic-head">
          <input type="checkbox" :checked="isSelected(TRANSLATION_TOPIC)" @change="toggleTopic(TRANSLATION_TOPIC)" />
          <span class="topic-body">
            <strong>Traduire des phrases</strong>
            <span class="muted">De l'allemand au français, avec des points même si tout n'est pas juste</span>
            <span class="topic-stats">{{ translations.length }} phrases · {{ translated }} déjà traduites</span>
          </span>
        </label>
        <button
          type="button"
          class="chip small-chip only"
          aria-label="Seulement ce thème : Traduire des phrases"
          @click="emit('start', TRANSLATION_TOPIC)"
        >
          Seulement ce thème →
        </button>
      </li>
    </ul>

    <div class="filter session-size">
      <span class="filter-label">Exercices par paquet</span>
      <div class="chips">
        <button
          v-for="n in sizes"
          :key="n"
          type="button"
          class="chip"
          :class="{ on: progress.settings.sessionSize === n }"
          :aria-pressed="progress.settings.sessionSize === n"
          @click="progress.settings.sessionSize = n"
        >
          {{ n }}
        </button>
      </div>
    </div>

    <p v-if="isEmpty" class="warn-text">Aucun exercice ne correspond à cette sélection.</p>
    <button class="primary big" :disabled="isEmpty" @click="emit('start')">C'est parti&nbsp;!</button>
  </section>
</template>
