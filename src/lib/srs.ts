import type { GapResult, RuleState } from '../types'

const HOUR = 3600_000
export const MAX_BOX = 5
export const BOX_INTERVALS = [0, 20 * HOUR, 72 * HOUR, 7 * 24 * HOUR, 16 * 24 * HOUR, 35 * 24 * HOUR]

export function newRuleState(): RuleState {
  return { box: 0, due: 0, correct: 0, wrong: 0 }
}

export function applyResult(
  prev: RuleState | undefined,
  result: GapResult,
  exerciseId: string,
  now: number,
): RuleState {
  const s = { ...(prev ?? newRuleState()), updated: now }
  if (result === 'correct') {
    s.correct++
    if (s.lastCorrectExercise !== exerciseId) {
      s.box = Math.min(MAX_BOX, s.box + 1)
      s.due = now + BOX_INTERVALS[s.box]
    }
    s.lastCorrectExercise = exerciseId
  } else {
    s.wrong++
    s.box = Math.max(0, s.box - 2)
    s.due = now
    s.lastCorrectExercise = undefined
  }
  return s
}

export function rulePriority(s: RuleState | undefined, now: number): number {
  if (!s || s.due <= now) return 1
  return 0.12 / s.box
}
