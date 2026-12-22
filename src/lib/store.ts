import { reactive, watch } from 'vue'
import type { GapCheck, LoadedExercise, Localized, Progress } from '../types'
import { emptyProgress, loadProgress, saveProgress } from './storage'
import { applyResult } from './srs'
import { ruleKey } from './scheduler'
import { frenchSpacing } from './typography'
import { dayKey } from './streak'

const RECENT_KEEP = 100

export const progress = reactive<Progress>(loadProgress())

watch(progress, (p) => saveProgress(p), { deep: true })

export function ruleText(text: Localized | undefined): string {
  const s = text?.[progress.settings.explanationLang] ?? ''
  return progress.settings.explanationLang === 'fr' ? frenchSpacing(s) : s
}

export function syncTopics(topicIds: string[]): void {
  const seen = progress.settings.seenTopics
  for (const id of topicIds) {
    if (seen.includes(id)) continue
    seen.push(id)
    if (!progress.selectedTopics.includes(id)) progress.selectedTopics.push(id)
  }
}

export function recordAnswer(ex: LoadedExercise, checks: GapCheck[], now = Date.now()): void {
  ex.gaps.forEach((gap, i) => {
    const { result, trap } = checks[i]
    const key = ruleKey(ex.topic, result === 'trap' && trap ? trap.rule : gap.rule)
    progress.rules[key] = applyResult(progress.rules[key], result, ex.id, now)
  })
  const today = dayKey(new Date(now))
  progress.days[today] = (progress.days[today] ?? 0) + 1
  const st = progress.exercises[ex.id] ?? { seen: 0, lastSeen: 0 }
  progress.exercises[ex.id] = { seen: st.seen + 1, lastSeen: now }
  progress.recent.push(ex.id)
  if (progress.recent.length > RECENT_KEEP) progress.recent.splice(0, progress.recent.length - RECENT_KEEP)
}

export function replaceProgress(p: Progress): void {
  Object.assign(progress, p)
}

export function resetProgress(): void {
  const { selectedTopics, settings, days } = progress
  Object.assign(progress, emptyProgress(), { selectedTopics, settings, days })
}
