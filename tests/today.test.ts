import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

const data = new Map<string, string>()
const documentStub = new EventTarget()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => void data.set(k, v),
  removeItem: (k: string) => void data.delete(k),
})

vi.useFakeTimers()
vi.setSystemTime(new Date(2026, 11, 23, 23, 50))

const { exercisesByTopic } = await import('../src/lib/content')
const { progress, recordAnswer, recordTranslation } = await import('../src/lib/store')
const { DAILY_GOAL } = await import('../src/lib/streak')
const { startDayClock, streak } = await import('../src/lib/today')
const UserMenu = (await import('../src/components/UserMenu.vue')).default

const ex = exercisesByTopic.conjugation.find((e) => e.gaps.length === 1)!
const answer = () => recordAnswer(ex, [{ result: 'wrong' }])
const render = () => renderToString(createSSRApp(UserMenu, { name: 'Test' }))
vi.stubGlobal('document', documentStub)
let stop = () => {}

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 11, 23, 23, 50))
  progress.days = { '2026-12-22': { phone: DAILY_GOAL } }
  stop = startDayClock()
})
afterEach(() => stop())

describe('points of the day', () => {
  it('gives a translation one point, even without a correct rule', () => {
    recordTranslation('trad-001', [], 0)
    expect(streak.value.todayCount).toBe(1)
  })
  it('reaches the goal with exercises, translations and other devices together', () => {
    progress.days['2026-12-23'] = { phone: DAILY_GOAL - 2 }
    answer()
    expect(streak.value).toMatchObject({ count: 1, todayDone: false })
    recordTranslation('trad-001', [], 0)
    expect(streak.value).toMatchObject({ count: 2, todayCount: DAILY_GOAL, todayDone: true })
  })
})

describe('midnight', () => {
  beforeEach(() => {
    progress.days['2026-12-23'] = { phone: 12 }
    expect(streak.value).toMatchObject({ count: 2, todayCount: 12, todayDone: true })
  })
  const pending = { count: 2, todayCount: 0, todayDone: false }

  it('starts a new day while the app stays open', () => {
    vi.advanceTimersByTime(11 * 60_000)
    expect(streak.value).toMatchObject(pending)
  })
  it('starts a new day when the app becomes visible again', () => {
    vi.setSystemTime(new Date(2026, 11, 24, 8, 0))
    documentStub.dispatchEvent(new Event('visibilitychange'))
    expect(streak.value).toMatchObject(pending)
  })
  it('books the first answer after midnight on the new day', () => {
    vi.setSystemTime(new Date(2026, 11, 24, 0, 0, 5))
    answer()
    expect(streak.value).toMatchObject({ ...pending, todayCount: 1 })
  })
})

describe('UserMenu', () => {
  it('greys the flame and names the missing exercises while the goal is pending', async () => {
    progress.days['2026-12-23'] = { phone: 6 }
    const html = await render()
    expect(html).toContain('class="off flame"')
    expect(html).toMatch(/Série : 1 jour\. 6 exercices aujourd.+hui\. Encore 4 pour/)
  })
  it('uses the singular for a single exercise', async () => {
    progress.days['2026-12-23'] = { phone: 1 }
    expect(await render()).toContain('1 exercice aujourd')
  })
  it('colours the flame once the goal is reached', async () => {
    progress.days['2026-12-23'] = { phone: 12 }
    const html = await render()
    expect(html).toContain('class="flame"')
    expect(html).toMatch(/Série : 2 jours\. 12 exercices aujourd.+hui\. Objectif du jour atteint/)
  })
})
