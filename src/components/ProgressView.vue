<script setup lang="ts">
import { ref } from 'vue'
import type { Rule, Topic } from '../types'
import { topics } from '../lib/content'
import { ruleKey } from '../lib/scheduler'
import { MAX_BOX } from '../lib/srs'
import { isStarted, progress, replaceProgress, resetProgress, resetRules } from '../lib/store'
import { parseProgress } from '../lib/storage'
import { ruleText } from '../lib/store'
import { hasPendingChanges, logout, syncNow, syncState, user } from '../lib/sync'
import LangToggle from './LangToggle.vue'
import RuleDialog from './RuleDialog.vue'

function syncLabel() {
  switch (syncState.status) {
    case 'syncing':
      return 'Synchronisation…'
    case 'ok':
      return `Synchronisé à ${new Date(syncState.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
    case 'offline':
      return 'Hors ligne : synchronisation dès que possible'
    case 'error':
      return syncState.message
    default:
      return 'Pas encore synchronisé'
  }
}

function switchUser() {
  const warning = hasPendingChanges()
    ? 'Certains progrès ne sont pas encore synchronisés et seront perdus sur cet appareil. Changer quand même ?'
    : 'Changer d\'utilisateur ? Tes progrès restent enregistrés sur le serveur.'
  if (confirm(warning)) logout()
}

const message = ref('')
const openRule = ref<Rule>()

function dueLabel(key: string) {
  if (!isStarted(key)) return 'nouveau'
  const diff = progress.rules[key].due - Date.now()
  if (diff <= 0) return 'à réviser'
  const h = Math.round(diff / 3600_000)
  return h < 48 ? `dans ${h} h` : `dans ${Math.round(h / 24)} jours`
}

function exportProgress() {
  const blob = new Blob([JSON.stringify(progress, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `papote-progres-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(a.href)
}

async function importProgress(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    replaceProgress(parseProgress(await file.text()))
    message.value = 'Progrès importés.'
  } catch (err) {
    message.value = `Échec de l'import\u00a0: ${(err as Error).message}`
  }
}

const topicKeys = (t: Topic) => t.rules.map((r) => ruleKey(t.id, r.id))

function resetTopic(t: Topic) {
  if (confirm(`Effacer tes progrès pour tout le thème «\u00a0${t.title}\u00a0»\u00a0?`)) resetRules(topicKeys(t))
}

function resetRule(t: Topic, r: Rule) {
  if (confirm(`Effacer tes progrès pour «\u00a0${ruleText(r.label)}\u00a0»\u00a0?`)) resetRules([ruleKey(t.id, r.id)])
}

function reset() {
  if (confirm('Effacer tous tes progrès\u00a0?')) resetProgress()
}
</script>

<template>
  <section class="progress">
    <div class="account">
      <div>
        <strong>{{ user.name }}</strong>
        <span class="muted small" :class="syncState.status">{{ syncLabel() }}</span>
      </div>
      <div class="account-actions">
        <button class="ghost" :disabled="syncState.status === 'syncing'" @click="syncNow">Synchroniser</button>
        <button class="ghost" @click="switchUser">Changer d'utilisateur</button>
      </div>
    </div>
    <div class="progress-head">
      <span class="muted small">Langue des explications</span>
      <LangToggle />
    </div>
    <div v-for="t in topics" :key="t.id" class="progress-topic">
      <div class="progress-title">
        <h2>{{ t.title }}</h2>
        <button
          v-if="topicKeys(t).some(isStarted)"
          type="button"
          class="reset"
          :aria-label="`Réinitialiser le thème ${t.title}`"
          @click="resetTopic(t)"
        >
          Réinitialiser
        </button>
      </div>
      <ul>
        <li v-for="r in t.rules" :key="r.id" @click="openRule = r">
          <button type="button" class="rule-label" aria-haspopup="dialog">{{ ruleText(r.label) }}</button>
          <span class="boxes" :title="`Boîte ${progress.rules[ruleKey(t.id, r.id)]?.box ?? 0} sur ${MAX_BOX}`">
            <span
              v-for="b in MAX_BOX"
              :key="b"
              class="box"
              :class="{ filled: (progress.rules[ruleKey(t.id, r.id)]?.box ?? 0) >= b }"
            />
          </span>
          <span class="muted small">
            {{ progress.rules[ruleKey(t.id, r.id)]?.correct ?? 0 }}✓
            {{ progress.rules[ruleKey(t.id, r.id)]?.wrong ?? 0 }}✗ ·
            {{ dueLabel(ruleKey(t.id, r.id)) }}
          </span>
          <button
            v-if="isStarted(ruleKey(t.id, r.id))"
            type="button"
            class="reset"
            :aria-label="`Réinitialiser ${ruleText(r.label)}`"
            @click.stop="resetRule(t, r)"
          >
            Réinitialiser
          </button>
        </li>
      </ul>
    </div>
    <div class="backup">
      <button class="ghost" @click="exportProgress">Exporter les progrès</button>
      <label class="ghost file">
        Importer
        <input type="file" accept="application/json" @change="importProgress" />
      </label>
      <button class="ghost danger" @click="reset">Réinitialiser</button>
    </div>
    <p v-if="message" class="muted">{{ message }}</p>
    <RuleDialog v-if="openRule" :rule="openRule" @close="openRule = undefined" />
  </section>
</template>
