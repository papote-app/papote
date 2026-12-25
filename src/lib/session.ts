import type { GapCheck } from '../types'

const KEY = 'papote:session'
const TRANSLATION_KEY = 'papote:translation'
const RESULTS = ['correct', 'accent', 'trap', 'wrong']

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
  revealed?: boolean
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

function isCheck(v: unknown): boolean {
  if (!isObject(v) || !RESULTS.includes(v.result as string)) return false
  return v.result !== 'trap' || (isObject(v.trap) && typeof v.trap.rule === 'string')
}

function isSession(s: unknown): s is Session {
  if (!isObject(s)) return false
  if (![s.size, s.done, s.shown, s.gapsTotal, s.gapsCorrect].every(isCount)) return false
  if (typeof s.exercise !== 'string') return false
  if (s.revealed !== undefined && typeof s.revealed !== 'boolean') return false
  if (!isObject(s.missed) || !Object.values(s.missed).every(isCount)) return false
  if (!Array.isArray(s.values) || !s.values.every((v) => typeof v === 'string')) return false
  const [size, done] = [s.size as number, s.done as number]
  if (s.checks === null) return done < size
  return Array.isArray(s.checks) && s.checks.length === s.values.length && s.checks.every(isCheck) && done <= size
}

export interface TranslationSession {
  ids: string[]
  /** points in percent of the checked sentences, so its length is also the position */
  percents: number[]
  value: string
  checked: boolean
  /** typed answer of the sentence before the current one */
  previous?: string
}

function isTranslationSession(s: unknown): s is TranslationSession {
  if (!isObject(s) || typeof s.value !== 'string' || typeof s.checked !== 'boolean') return false
  if (!Array.isArray(s.ids) || !s.ids.every((id) => typeof id === 'string')) return false
  if (!Array.isArray(s.percents) || !s.percents.every(isCount)) return false
  if (s.previous !== undefined && (typeof s.previous !== 'string' || s.percents.length <= (s.checked ? 1 : 0))) return false
  return s.checked ? s.percents.length > 0 && s.percents.length <= s.ids.length : s.percents.length < s.ids.length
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
export const loadTranslationSession = () => load(TRANSLATION_KEY, isTranslationSession)
export const saveTranslationSession = (s: TranslationSession) => save(TRANSLATION_KEY, s)

export function hasSession(): boolean {
  return loadSession() !== null
}

export function hasTranslationSession(): boolean {
  return loadTranslationSession() !== null
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY)
    localStorage.removeItem(TRANSLATION_KEY)
  } catch {
    // storage blocked: nothing was saved
  }
}
