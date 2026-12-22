import type { LoadedExercise, Progress, Topic } from '../types'
import { rulePriority } from './srs'

export const RECENT_LIMIT = 25

export function ruleKey(topic: string, rule: string): string {
  return `${topic}:${rule}`
}

export function exerciseRules(ex: LoadedExercise): string[] {
  return ex.gaps.flatMap((g) => [g.rule, ...(g.traps ?? []).map((t) => t.rule)])
}

export function exerciseWeight(ex: LoadedExercise, progress: Progress, now: number): number {
  const priority = Math.max(
    ...exerciseRules(ex).map((r) => rulePriority(progress.rules[ruleKey(ex.topic, r)], now)),
  )
  const seen = progress.exercises[ex.id]?.seen ?? 0
  return priority / (1 + 0.3 * seen)
}

export function selectedOptions(topic: Topic, filterId: string, progress: Progress): string[] {
  const filter = topic.filters?.find((f) => f.id === filterId)
  if (!filter) return []
  return progress.settings.filters[topic.id]?.[filterId] ?? filter.options.map((o) => o.id)
}

export function matchesFilters(ex: LoadedExercise, topic: Topic, progress: Progress): boolean {
  return (topic.filters ?? []).every((f) => {
    const allowed = selectedOptions(topic, f.id, progress)
    return ex.gaps.every((g) => {
      const value = g.tags?.[f.id]
      return value === undefined || allowed.includes(value)
    })
  })
}

export function buildPool(
  topics: Topic[],
  exercisesByTopic: Record<string, LoadedExercise[]>,
  progress: Progress,
): LoadedExercise[] {
  return topics
    .filter((t) => progress.selectedTopics.includes(t.id))
    .flatMap((t) => (exercisesByTopic[t.id] ?? []).filter((ex) => matchesFilters(ex, t, progress)))
}

export function pickExercise(
  pool: LoadedExercise[],
  progress: Progress,
  now: number,
  random: () => number = Math.random,
): LoadedExercise | undefined {
  if (pool.length === 0) return undefined
  const ids = new Set(pool.map((ex) => ex.id))
  const window = Math.min(RECENT_LIMIT, Math.floor(pool.length / 2))
  const recentInPool = progress.recent.filter((id) => ids.has(id))
  const blocked = new Set(window > 0 ? recentInPool.slice(-window) : [])
  const candidates = pool.filter((ex) => !blocked.has(ex.id))
  const weights = candidates.map((ex) => exerciseWeight(ex, progress, now))
  const total = weights.reduce((a, b) => a + b, 0)
  let r = random() * total
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i]
    if (r < 0) return candidates[i]
  }
  return candidates[candidates.length - 1]
}
