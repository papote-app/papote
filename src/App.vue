<script setup lang="ts">
import { ref, watch } from 'vue'
import { topics } from './lib/content'
import { clearPracticeSession, clearTranslationSession, initialView, saveView, type View } from './lib/session'
import { syncTopics } from './lib/store'
import { access, startSync, user } from './lib/sync'
import NameView from './components/NameView.vue'
import HomeView from './components/HomeView.vue'
import PracticeView from './components/PracticeView.vue'
import TranslateView from './components/TranslateView.vue'
import ProgressView from './components/ProgressView.vue'
import StreakBadge from './components/StreakBadge.vue'
import UserAvatar from './components/UserAvatar.vue'

const view = ref<View>(initialView())
watch(view, saveView)

function leaveTo(target: View) {
  view.value = target
}

function startPractice() {
  clearPracticeSession()
  view.value = 'practice'
}

function startTranslation() {
  clearTranslationSession()
  view.value = 'translate'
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
    <StreakBadge v-if="user.name && !access.needed" @click="leaveTo('home')" />
    <UserAvatar v-if="user.name && !access.needed" :name="user.name" @click="leaveTo('progress')" />
  </header>
  <main>
    <NameView v-if="!user.name || access.needed" />
    <HomeView
      v-else-if="view === 'home'"
      @start="startPractice"
      @translate="startTranslation"
      @resume="view = 'practice'"
      @resume-translation="view = 'translate'"
    />
    <PracticeView v-else-if="view === 'practice'" @exit="leaveTo('home')" />
    <TranslateView v-else-if="view === 'translate'" @exit="leaveTo('home')" />
    <ProgressView v-else />
  </main>
</template>
