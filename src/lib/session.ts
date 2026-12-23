import type { GapCheck } from '../types'

const KEY = 'papote:session'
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

export function loadSession(): Session | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return isSession(data) ? data : null
  } catch {
    return null
  }
}

export function saveSession(s: Session): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // storage blocked or full: the packet just cannot be resumed
  }
}

export function hasSession(): boolean {
  return loadSession() !== null
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // storage blocked: nothing was saved
  }
}
