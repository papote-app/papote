<script setup lang="ts">
import { ref } from 'vue'
import { topics } from './lib/content'
import { syncTopics } from './lib/store'
import HomeView from './components/HomeView.vue'
import PracticeView from './components/PracticeView.vue'
import ProgressView from './components/ProgressView.vue'

type View = 'home' | 'practice' | 'progress'
const view = ref<View>('home')
syncTopics(topics.map((t) => t.id))
</script>

<template>
  <header class="topbar">
    <button class="brand" @click="view = 'home'">papote</button>
    <nav>
      <button :class="{ active: view === 'home' }" @click="view = 'home'">Thèmes</button>
      <button :class="{ active: view === 'progress' }" @click="view = 'progress'">Progrès</button>
    </nav>
  </header>
  <main>
    <HomeView v-if="view === 'home'" @start="view = 'practice'" />
    <PracticeView v-else-if="view === 'practice'" @exit="view = 'home'" />
    <ProgressView v-else />
  </main>
</template>
