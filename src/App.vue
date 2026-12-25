<script setup lang="ts">
import { ref } from 'vue'
import { topics } from './lib/content'
import { clearSession, hasSession, hasTranslationSession } from './lib/session'
import { syncTopics } from './lib/store'
import { access, startSync, user } from './lib/sync'
import NameView from './components/NameView.vue'
import HomeView from './components/HomeView.vue'
import PracticeView from './components/PracticeView.vue'
import TranslateView from './components/TranslateView.vue'
import ProgressView from './components/ProgressView.vue'
import StreakBadge from './components/StreakBadge.vue'
import UserAvatar from './components/UserAvatar.vue'

type View = 'home' | 'practice' | 'translate' | 'progress'
const view = ref<View>(hasSession() ? 'practice' : hasTranslationSession() ? 'translate' : 'home')

function leaveTo(target: View) {
  clearSession()
  view.value = target
}

syncTopics(topics.map((t) => t.id))
startSync()
</script>

<template>
  <header class="topbar">
    <button class="brand" @click="leaveTo('home')">papote</button>
    <nav v-if="user.name && !access.needed">
      <button :class="{ active: view === 'home' }" @click="leaveTo('home')">Thèmes</button>
      <button :class="{ active: view === 'progress' }" @click="leaveTo('progress')">Progrès</button>
    </nav>
    <StreakBadge v-if="user.name && !access.needed" />
    <UserAvatar v-if="user.name && !access.needed" :name="user.name" @click="leaveTo('progress')" />
  </header>
  <main>
    <NameView v-if="!user.name || access.needed" />
    <HomeView v-else-if="view === 'home'" @start="view = 'practice'" @translate="view = 'translate'" />
    <PracticeView v-else-if="view === 'practice'" @exit="leaveTo('home')" />
    <TranslateView v-else-if="view === 'translate'" @exit="leaveTo('home')" />
    <ProgressView v-else />
  </main>
</template>
