export const DAILY_GOAL = 10
export const FREEZES_PER_WEEK = 2

export type DayState = 'done' | 'frozen' | 'missed' | 'today' | 'future'

export interface StreakInfo {
  count: number
  todayCount: number
  todayDone: boolean
  freezesUsedThisWeek: number
  week: { key: string; state: DayState }[]
}

const pad = (n: number) => String(n).padStart(2, '0')

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function parse(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(key: string, n: number): string {
  const d = parse(key)
  d.setDate(d.getDate() + n)
  return dayKey(d)
}

export function weekStart(key: string): string {
  return addDays(key, -((parse(key).getDay() + 6) % 7))
}

export function dailyTotals(days: Record<string, Record<string, number>>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(days).map(([day, devices]) => [day, Object.values(devices).reduce((a, b) => a + b, 0)]),
  )
}

export function computeStreak(days: Record<string, number>, today: string): StreakInfo {
  const learned = (k: string) => (days[k] ?? 0) >= DAILY_GOAL
  const learnedKeys = Object.keys(days).filter(learned).sort()
  const frozen = new Set<string>()
  const freezes = new Map<string, number>()
  let count = learned(today) ? 1 : 0

  if (learnedKeys.length > 0) {
    const earliest = learnedKeys[0]
    for (let d = addDays(today, -1); d >= earliest; d = addDays(d, -1)) {
      if (learned(d)) {
        count++
        continue
      }
      const w = weekStart(d)
      const used = freezes.get(w) ?? 0
      if (used >= FREEZES_PER_WEEK) break
      freezes.set(w, used + 1)
      frozen.add(d)
    }
  }
  if (count === 0) {
    frozen.clear()
    freezes.clear()
  }

  const monday = weekStart(today)
  const week = Array.from({ length: 7 }, (_, i) => {
    const key = addDays(monday, i)
    let state: DayState
    if (key > today) state = 'future'
    else if (learned(key)) state = 'done'
    else if (key === today) state = 'today'
    else if (frozen.has(key)) state = 'frozen'
    else state = 'missed'
    return { key, state }
  })

  return {
    count,
    todayCount: days[today] ?? 0,
    todayDone: learned(today),
    freezesUsedThisWeek: freezes.get(monday) ?? 0,
    week,
  }
}

export const plural = (n: number, word: string) => (n < 2 ? word : `${word}s`)
