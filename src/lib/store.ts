import { reactive, ref, watch } from 'vue'
import type { GapCheck, LoadedExercise, Localized, Progress, SyncedProgress } from '../types'
import { emptyProgress, getDeviceId, loadProgress, saveProgress } from './storage'
import { applyResult, newRuleState } from './srs'
import { exerciseRules, ruleKey } from './scheduler'
import { findExercise, hasTenseChoice } from './content'
import { frenchSpacing } from './typography'
import { dayKey } from './streak'
import { clearSession } from './session'

const RECENT_KEEP = 100
/** Sentences translated worse than this (in percent) come back soon. */
export const TRANSLATION_PASS = 60

export const progress = reactive<Progress>(loadProgress())

export const revision = ref(0)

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

function countAnswer(id: string, now: number): void {
  const today = dayKey(new Date(now))
  const device = getDeviceId()
  progress.days[today] = { ...progress.days[today], [device]: (progress.days[today]?.[device] ?? 0) + 1 }
  const st = progress.exercises[id] ?? { seen: 0, lastSeen: 0 }
  progress.exercises[id] = { seen: st.seen + 1, lastSeen: now }
}

function remember(id: string, retry: boolean): void {
  progress.retry = progress.retry.filter((r) => r !== id)
  if (retry) progress.retry.push(id)
  progress.recent.push(id)
  if (progress.recent.length > RECENT_KEEP) progress.recent.splice(0, progress.recent.length - RECENT_KEEP)
}

/** In a drill the rule is fresh in mind, so right answers leave the drilled rule untouched; mistakes still count. */
export function recordAnswer(
  ex: LoadedExercise,
  checks: GapCheck[],
  revealed = false,
  now = Date.now(),
  drilledRule?: string,
): void {
  let retry = false
  ex.gaps.forEach((gap, i) => {
    const { result, trap } = checks[i]
    const rules = new Set([result === 'trap' && trap ? trap.rule : gap.rule])
    if (result === 'correct' && !(revealed && hasTenseChoice(ex, i))) gap.traps?.forEach((t) => rules.add(t.rule))
    if (result === 'correct' && drilledRule) rules.delete(drilledRule)
    for (const rule of rules) {
      const key = ruleKey(ex.topic, rule)
      progress.rules[key] = applyResult(progress.rules[key], result, ex.id, now)
      if (result !== 'correct' && progress.rules[key].box === 0) retry = true
    }
  })
  countAnswer(ex.id, now)
  remember(ex.id, retry)
  revision.value++
}

/** Translations only ever promote rules: mistakes there cost points, not progress. */
export function recordTranslation(id: string, correctRules: string[], percent: number, now = Date.now()): void {
  for (const key of correctRules) progress.rules[key] = applyResult(progress.rules[key], 'correct', id, now)
  countAnswer(id, now)
  remember(id, percent < TRANSLATION_PASS)
  revision.value++
}

export function syncedPart(): SyncedProgress {
  const { version, resetAt, rules, exercises, days } = progress
  return { version, resetAt, rules, exercises, days }
}

export function applySynced(p: SyncedProgress): void {
  progress.resetAt = p.resetAt
  progress.rules = p.rules
  progress.exercises = p.exercises
  progress.days = p.days
}

export function clearSynced(): void {
  const empty = emptyProgress()
  applySynced(empty)
  progress.recent = []
  progress.retry = []
  clearSession()
}

export const isStarted = (key: string) => !!progress.rules[key] && progress.rules[key].correct + progress.rules[key].wrong > 0

/** Keeps the rules as new ones with a fresh timestamp: deleted ones would come back with the next sync. */
export function resetRules(keys: string[], now = Date.now()): void {
  for (const key of keys) if (isStarted(key)) progress.rules[key] = { ...newRuleState(), updated: now }
  const reset = new Set(keys)
  progress.retry = progress.retry.filter((id) => {
    const ex = findExercise(id)
    return !ex || !exerciseRules(ex).some((r) => reset.has(ruleKey(ex.topic, r)))
  })
  revision.value++
}

export function replaceProgress(p: Progress): void {
  Object.assign(progress, p)
  clearSession()
  revision.value++
}

export function resetProgress(now = Date.now()): void {
  progress.resetAt = now
  progress.rules = {}
  progress.exercises = {}
  progress.recent = []
  progress.retry = []
  clearSession()
  revision.value++
}
