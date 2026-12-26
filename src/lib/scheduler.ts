import type { GapCheck, LoadedExercise, Progress, Settings, Topic } from '../types'
import { COMPOUND_RULES, ruleToReview } from './checker'
import { rulePriority } from './srs'

export const RECENT_LIMIT = 25
export const DRILL_SIZE = 5
/** Exercises of neighbouring rules in a drill whose own rule nearly always has the same answer. */
export const DRILL_CONTRAST = 2
/** A missed exercise comes back after this many others, then with this chance per pick, so new ones still get a turn. */
export const RETRY_GAP = 4
export const RETRY_CHANCE = 0.5
/** Whole sentences are selected like a topic, but have no rules or filters of their own. */
export const TRANSLATION_TOPIC = 'traduction'

/** The part of the progress that decides which exercises a packet draws from. */
export interface Scope {
  selectedTopics: string[]
  settings: Pick<Settings, 'filters'>
}

export function copyScope({ selectedTopics, settings }: Scope): Scope {
  return JSON.parse(JSON.stringify({ selectedTopics, settings: { filters: settings.filters } }))
}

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

export function selectedOptions(topic: Topic, filterId: string, scope: Scope): string[] {
  const filter = topic.filters?.find((f) => f.id === filterId)
  if (!filter) return []
  return scope.settings.filters[topic.id]?.[filterId] ?? filter.options.map((o) => o.id)
}

export function matchesFilters(ex: LoadedExercise, topic: Topic, scope: Scope): boolean {
  return (topic.filters ?? []).every((f) => {
    const allowed = selectedOptions(topic, f.id, scope)
    return ex.gaps.every((g) => {
      const value = g.tags?.[f.id]
      return value === undefined || allowed.includes(value)
    })
  })
}

export function buildPool(
  topics: Topic[],
  exercisesByTopic: Record<string, LoadedExercise[]>,
  scope: Scope,
): LoadedExercise[] {
  return topics
    .filter((t) => scope.selectedTopics.includes(t.id))
    .flatMap((t) => (exercisesByTopic[t.id] ?? []).filter((ex) => matchesFilters(ex, t, scope)))
}

/** Translations get the same share of a mixed packet as each selected topic. */
export function isTranslationTurn(scope: Scope, poolSize: number, random: () => number = Math.random): boolean {
  if (!scope.selectedTopics.includes(TRANSLATION_TOPIC)) return false
  return poolSize === 0 || random() * scope.selectedTopics.length < 1
}

/** A missed exercise or badly translated sentence that should come back now, longest waiting first. */
export function pickMissed(
  pool: LoadedExercise[],
  translationIds: string[],
  progress: Progress,
  random: () => number = Math.random,
): string | undefined {
  const justSeen = progress.recent.slice(-RETRY_GAP)
  const unlearned = (ex: LoadedExercise) => exerciseRules(ex).some((r) => !progress.rules[ruleKey(ex.topic, r)]?.box)
  const missed = progress.retry.find(
    (id) => !justSeen.includes(id) && (translationIds.includes(id) || pool.some((ex) => ex.id === id && unlearned(ex))),
  )
  return missed !== undefined && random() < RETRY_CHANCE ? missed : undefined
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

/** Rules a checked exercise can be drilled on, matching the explanations shown. */
export function drillRules(ex: LoadedExercise, values: string[], checks: GapCheck[]): string[] {
  const rules = ex.gaps.map((gap, i) => {
    const rule = ruleToReview(values[i], gap, checks[i])
    return COMPOUND_RULES[rule] ? gap.rule : rule
  })
  return [...new Set(rules)]
}

export function drillCandidates(topicExercises: LoadedExercise[], rule: string, excluded: string[]): LoadedExercise[] {
  return topicExercises.filter((ex) => !excluded.includes(ex.id) && exerciseRules(ex).includes(rule))
}

export function pickDrill(
  candidates: LoadedExercise[],
  progress: Progress,
  now: number,
  random: () => number = Math.random,
  size = DRILL_SIZE,
): LoadedExercise[] {
  const picked: LoadedExercise[] = []
  while (picked.length < size) {
    const ex = pickExercise(candidates.filter((c) => !picked.includes(c)), progress, now, random)
    if (!ex) break
    picked.push(ex)
  }
  return picked
}

function shuffle<T>(list: T[], random: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Exercises of the rule, mixed with one each of up to DRILL_CONTRAST neighbouring rules. */
export function buildDrill(
  topicExercises: LoadedExercise[],
  rule: string,
  contrast: string[],
  excluded: string[],
  progress: Progress,
  now: number,
  random: () => number = Math.random,
): LoadedExercise[] {
  const mixed: LoadedExercise[] = []
  for (const other of shuffle(contrast, random)) {
    if (mixed.length === DRILL_CONTRAST) break
    const candidates = drillCandidates(topicExercises, other, [...excluded, ...mixed.map((ex) => ex.id)])
      .filter((ex) => !exerciseRules(ex).includes(rule))
    mixed.push(...pickDrill(candidates, progress, now, random, 1))
  }
  const own = pickDrill(drillCandidates(topicExercises, rule, excluded), progress, now, random, DRILL_SIZE - mixed.length)
  return own.length ? shuffle([...own, ...mixed], random) : []
}
