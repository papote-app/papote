<script setup lang="ts">
import { ref, watch } from 'vue'
import { topics } from './lib/content'
import { clearSession, initialView, saveView, type View } from './lib/session'
import { TRANSLATION_TOPIC } from './lib/scheduler'
import { syncTopics } from './lib/store'
import { access, startSync, user } from './lib/sync'
import NameView from './components/NameView.vue'
import HomeView from './components/HomeView.vue'
import PracticeView from './components/PracticeView.vue'
import ProgressView from './components/ProgressView.vue'
import UserMenu from './components/UserMenu.vue'

const view = ref<View>(initialView())
const only = ref<string>()
watch(view, saveView)

function leaveTo(target: View) {
  view.value = target
}

function startPractice(topic?: string) {
  clearSession()
  only.value = topic
  view.value = 'practice'
}

syncTopics([...topics.map((t) => t.id), TRANSLATION_TOPIC])
startSync()
</script>

<template>
  <header class="topbar">
    <button class="brand" @click="leaveTo('home')">papote</button>
    <nav v-if="user.name && !access.needed">
      <button :class="{ active: view === 'home' }" @click="leaveTo('home')">Thèmes</button>
      <button :class="{ active: view === 'progress' }" @click="leaveTo('progress')">Progrès</button>
    </nav>
    <UserMenu v-if="user.name && !access.needed" :name="user.name" />
  </header>
  <main>
    <NameView v-if="!user.name || access.needed" />
    <HomeView
      v-else-if="view === 'home'"
      @start="startPractice"
      @resume="view = 'practice'"
    />
    <PracticeView v-else-if="view === 'practice'" :only="only" @exit="leaveTo('home')" />
    <ProgressView v-else />
  </main>
</template>
