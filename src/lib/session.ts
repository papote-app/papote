import type { GapCheck } from '../types'
import type { Scope } from './scheduler'

const KEY = 'papote:session'
const VIEW_KEY = 'papote:view'
const RESULTS = ['correct', 'accent', 'trap', 'wrong']

const VIEWS = ['home', 'practice', 'progress'] as const
export type View = (typeof VIEWS)[number]

export interface Answered {
  exercise: string
  values: string[]
  checks: GapCheck[]
  revealed?: boolean
}

export interface DrillItem {
  exercise: string
  rule: string
}

export interface Session {
  size: number
  exercise: string
  done: number
  shown: number
  gapsTotal: number
  gapsCorrect: number
  missed: Record<string, number>
  values: string[]
  checks: GapCheck[] | null
  /** gaps checked so far, while others are still open (`checks` is null until all are done) */
  partial?: (GapCheck | null)[]
  revealed?: boolean
  /** selection the packet was started with */
  scope?: Scope
  /** answered exercises of the packet, oldest first */
  history?: Answered[]
  /** only in packets saved by older versions, which kept just the last answer */
  previous?: Answered
  /** drill exercises that come before the packet continues */
  queue?: DrillItem[]
  /** drilled rule, if the current exercise belongs to a drill */
  drill?: string
  /** the packet was started for this topic alone */
  only?: string
  /** points of the translated sentences in percent */
  percents?: number[]
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string')
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

function isCheck(v: unknown): boolean {
  if (!isObject(v) || !RESULTS.includes(v.result as string)) return false
  return v.result !== 'trap' || (isObject(v.trap) && typeof v.trap.rule === 'string')
}

function isAnswer(s: Record<string, unknown>): boolean {
  if (typeof s.exercise !== 'string' || !isStrings(s.values)) return false
  if (s.revealed !== undefined && typeof s.revealed !== 'boolean') return false
  return s.checks === null || (Array.isArray(s.checks) && s.checks.length === s.values.length && s.checks.every(isCheck))
}

function isScope(v: unknown): boolean {
  if (!isObject(v) || !isStrings(v.selectedTopics) || !isObject(v.settings) || !isObject(v.settings.filters)) return false
  return Object.values(v.settings.filters).every((f) => isObject(f) && Object.values(f).every(isStrings))
}

function isPartial(v: unknown, gaps: number): boolean {
  return Array.isArray(v) && v.length === gaps && v.includes(null) && v.every((c) => c === null || isCheck(c))
}

const isAnswered = (v: unknown) => isObject(v) && v.checks !== null && isAnswer(v)

const isDrillItem = (v: unknown) => isObject(v) && typeof v.exercise === 'string' && typeof v.rule === 'string'

function isSession(s: unknown): s is Session {
  if (!isObject(s)) return false
  if (![s.size, s.done, s.shown, s.gapsTotal, s.gapsCorrect].every(isCount)) return false
  if (!isAnswer(s)) return false
  if (s.partial !== undefined && !isPartial(s.partial, (s.values as string[]).length)) return false
  if (s.scope !== undefined && !isScope(s.scope)) return false
  if (s.previous !== undefined && !isAnswered(s.previous)) return false
  if (s.history !== undefined && !(Array.isArray(s.history) && s.history.every(isAnswered))) return false
  if (s.queue !== undefined && !(Array.isArray(s.queue) && s.queue.every(isDrillItem))) return false
  if (s.drill !== undefined && typeof s.drill !== 'string') return false
  if (s.only !== undefined && typeof s.only !== 'string') return false
  if (s.percents !== undefined && !(Array.isArray(s.percents) && s.percents.every(isCount))) return false
  if (!isObject(s.missed) || !Object.values(s.missed).every(isCount)) return false
  const [size, done] = [s.size as number, s.done as number]
  return s.checks === null ? done < size : done <= size
}

function load<T>(key: string, valid: (v: unknown) => v is T): T | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
    return valid(data) ? data : null
  } catch {
    return null
  }
}

function save(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage blocked or full: the packet just cannot be resumed
  }
}

export const loadSession = () => load(KEY, isSession)
export const saveSession = (s: Session) => save(KEY, s)

export function hasSession(): boolean {
  return loadSession() !== null
}

function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // storage blocked: nothing was saved
  }
}

export const clearSession = () => remove(KEY)

const isView = (v: unknown): v is View => VIEWS.includes(v as View)

export const saveView = (view: View) => save(VIEW_KEY, view)

/** A packet is only reopened if the user was in it. Without a stored view (older versions) a stored packet means that. */
export function initialView(): View {
  const view = load(VIEW_KEY, isView)
  if ((view ?? 'practice') === 'practice' && hasSession()) return 'practice'
  return 'home'
}
