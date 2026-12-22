import { describe, expect, it } from 'vitest'
import { addDays, computeStreak, DAILY_GOAL, weekStart } from '../src/lib/streak'

const G = DAILY_GOAL
// 2026-12-21 is a Monday
const days = (entries: [string, number][]) => Object.fromEntries(entries)

describe('date helpers', () => {
  it('finds monday and adds days across month borders', () => {
    expect(weekStart('2026-12-27')).toBe('2026-12-21')
    expect(weekStart('2026-12-21')).toBe('2026-12-21')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })
})

describe('computeStreak', () => {
  it('is zero without learning days', () => {
    expect(computeStreak({}, '2026-12-23').count).toBe(0)
  })
  it('counts consecutive learning days and keeps today pending', () => {
    const s = computeStreak(days([['2026-12-21', G], ['2026-12-22', G], ['2026-12-23', 3]]), '2026-12-23')
    expect(s.count).toBe(2)
    expect(s.todayDone).toBe(false)
    expect(s.todayCount).toBe(3)
    expect(s.week.map((d) => d.state)).toEqual(['done', 'done', 'today', 'future', 'future', 'future', 'future'])
  })
  it('does not count days below the goal', () => {
    expect(computeStreak(days([['2026-12-22', G - 1]]), '2026-12-23').count).toBe(0)
  })
  it('freezes up to two missed days per week without counting them', () => {
    const s = computeStreak(days([['2026-12-21', G], ['2026-12-24', G]]), '2026-12-24')
    expect(s.count).toBe(2)
    expect(s.freezesUsedThisWeek).toBe(2)
    expect(s.week.map((d) => d.state).slice(0, 4)).toEqual(['done', 'frozen', 'frozen', 'done'])
  })
  it('breaks on the third missed day of a week', () => {
    const s = computeStreak(days([['2026-12-21', G], ['2026-12-25', G]]), '2026-12-25')
    expect(s.count).toBe(1)
  })
  it('resets the freeze budget every monday', () => {
    const s = computeStreak(
      days([['2026-12-17', G], ['2026-12-20', G], ['2026-12-23', G]]),
      '2026-12-23',
    )
    expect(s.count).toBe(3)
  })
  it('loses the streak once pending missed days exceed the budget', () => {
    const s = computeStreak(days([['2026-12-21', G]]), '2026-12-25')
    expect(s.count).toBe(0)
    expect(s.week.every((d) => d.state !== 'frozen')).toBe(true)
  })
})

import { dailyTotals } from '../src/lib/streak'
import { parseProgress } from '../src/lib/storage'

describe('per-device day counts', () => {
  it('sums all devices per day', () => {
    expect(dailyTotals({ '2026-12-22': { phone: 6, desktop: 4 }, '2026-12-21': { phone: 2 } })).toEqual({
      '2026-12-22': 10,
      '2026-12-21': 2,
    })
  })
  it('migrates old single-number day counts to this device', () => {
    const p = parseProgress(JSON.stringify({ version: 1, rules: {}, exercises: {}, days: { '2026-12-22': 7 } }))
    const devices = Object.values(p.days['2026-12-22'])
    expect(devices).toEqual([7])
    expect(p.resetAt).toBe(0)
  })
})
