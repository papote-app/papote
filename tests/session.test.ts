import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

const data = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => data.get(k) ?? null,
  setItem: (k: string, v: string) => void data.set(k, v),
  removeItem: (k: string) => void data.delete(k),
})

const {
  clearPracticeSession, clearSession, clearTranslationSession, hasSession, hasTranslationSession, initialView,
  loadSession, loadTranslationSession, saveSession, saveTranslationSession, saveView,
} = await import('../src/lib/session')
const { copyScope } = await import('../src/lib/scheduler')
const { exercisesByTopic, topics } = await import('../src/lib/content')
const { clearSynced, progress, replaceProgress, resetProgress, syncTopics } = await import('../src/lib/store')
const { emptyProgress, parseProgress } = await import('../src/lib/storage')
const PracticeView = (await import('../src/components/PracticeView.vue')).default
const TranslateView = (await import('../src/components/TranslateView.vue')).default

const KEY = 'papote:session'
const ex = exercisesByTopic.conjugation.find((e) => e.gaps.length === 1)!
const session = {
  size: 10,
  exercise: ex.id,
  done: 3,
  shown: 4,
  gapsTotal: 5,
  gapsCorrect: 4,
  missed: { 'conjugation:pc-avoir': 1 },
  values: ['brouillon'],
  checks: null,
}
const render = () => renderToString(createSSRApp(PracticeView))

beforeEach(() => {
  data.clear()
  syncTopics(topics.map((t) => t.id))
})

describe('session storage', () => {
  it('round-trips and clears', () => {
    expect(hasSession()).toBe(false)
    saveSession(session)
    expect(loadSession()).toEqual(session)
    clearSession()
    expect(hasSession()).toBe(false)
  })
  it('ignores corrupt data', () => {
    const bad = [
      '{',
      'null',
      '[]',
      ...[
        { size: 'x' },
        { done: -1 },
        { done: 10 },
        { missed: null },
        { values: [1] },
        { checks: [] },
        { checks: [{ result: 'nope' }] },
        { checks: [{ result: 'trap' }] },
        { scope: { selectedTopics: ['x'] } },
        { scope: { selectedTopics: [], settings: { filters: { x: { y: 'z' } } } } },
        { previous: { exercise: 'x', values: ['a'], checks: null } },
        { previous: { exercise: 'x', values: ['a'], checks: [] } },
        { queue: ['x'] },
        { drill: 1 },
      ].map((patch) => JSON.stringify({ ...session, ...patch })),
    ]
    for (const raw of bad) {
      data.set(KEY, raw)
      expect(hasSession(), raw).toBe(false)
    }
  })
  it('survives blocked storage', () => {
    const blocked = () => {
      throw new Error('blocked')
    }
    const original = globalThis.localStorage
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked })
    expect(() => saveSession(session)).not.toThrow()
    expect(() => clearSession()).not.toThrow()
    expect(hasSession()).toBe(false)
    vi.stubGlobal('localStorage', original)
  })
  it('ends on logout, reset and import', () => {
    for (const end of [clearSynced, resetProgress, () => replaceProgress(emptyProgress())]) {
      saveSession(session)
      end()
      expect(hasSession()).toBe(false)
    }
  })
})

describe('PracticeView', () => {
  it('starts and stores a new packet without a session', async () => {
    expect(await render()).toContain(`1 / ${progress.settings.sessionSize}`)
    expect(loadSession()).toMatchObject({ done: 0, shown: 1, checks: null })
  })
  it('resumes unchecked input', async () => {
    saveSession(session)
    const html = await render()
    expect(html).toContain('4 / 10')
    expect(html).toContain('value="brouillon"')
    expect(html).toContain('Vérifier')
    expect(loadSession()).toEqual(session)
  })
  it('resumes a checked exercise without recording it again', async () => {
    const checked = { ...session, done: 4, checks: [{ result: 'wrong' as const }] }
    saveSession(checked)
    const before = JSON.stringify(progress)
    const html = await render()
    expect(html).toContain('Suivant')
    expect(html).toContain('class="solution"')
    expect(JSON.stringify(progress)).toBe(before)
    expect(loadSession()).toEqual(checked)
  })
  it('replaces an exercise that no longer fits and keeps the counters', async () => {
    for (const patch of [{ exercise: 'gone' }, { values: ['a', 'b', 'c', 'd'] }]) {
      saveSession({ ...session, ...patch })
      expect(await render()).toContain('4 / 10')
      expect(loadSession()).toMatchObject({ done: 3, shown: 4, gapsTotal: 5, missed: session.missed, checks: null })
      expect(loadSession()!.exercise).not.toBe('gone')
    }
  })
  it('moves on, or finishes, when an answered exercise is gone', async () => {
    const checks = [{ result: 'correct' as const }]
    saveSession({ ...session, exercise: 'gone', done: 4, checks })
    expect(await render()).toContain('5 / 10')
    saveSession({ ...session, exercise: 'gone', done: 10, shown: 10, checks })
    expect(await render()).toContain('Paquet terminé')
    expect(hasSession()).toBe(false)
  })
  it('keeps the selection the packet was started with', async () => {
    const scope = { selectedTopics: ['pronoms-relatifs'], settings: { filters: {} } }
    for (let i = 0; i < 5; i++) {
      saveSession({ ...session, exercise: 'gone', scope })
      await render()
      expect(exercisesByTopic['pronoms-relatifs'].map((e) => e.id)).toContain(loadSession()!.exercise)
      expect(loadSession()!.scope).toEqual(scope)
    }
  })
  it('offers the previous exercise only while it exists', async () => {
    const previous = { exercise: ex.id, values: ['x'], checks: [{ result: 'wrong' as const }], revealed: true }
    saveSession({ ...session, previous })
    expect(await render()).toContain('Revoir la dernière')
    expect(loadSession()!.previous).toEqual(previous)
    saveSession({ ...session, previous: { ...previous, exercise: 'gone' } })
    expect(await render()).not.toContain('Revoir la dernière')
  })
  it('continues a drill after a reload, then the packet', async () => {
    const [a, b] = exercisesByTopic.determinants
    const queue = [a, b].map((e) => ({ exercise: e.id, rule: 'partitif' }))
    const gone = { exercise: 'gone', done: 4, checks: [{ result: 'correct' as const }] }
    saveSession({ ...session, ...gone, queue })
    await render()
    expect(loadSession()).toMatchObject({ exercise: a.id, drill: 'partitif', queue: [queue[1]] })
    await render()
    expect(loadSession()).toMatchObject({ exercise: a.id, drill: 'partitif', queue: [queue[1]] })
    saveSession({ ...loadSession()!, ...gone, queue: [] })
    await render()
    expect(loadSession()!.drill).toBeUndefined()
  })
})

describe('pending packets', () => {
  const translation = { ids: ['trad-001'], percents: [], value: '', checked: false }

  it('are cleared separately', () => {
    saveSession(session)
    saveTranslationSession(translation)
    clearPracticeSession()
    expect([hasSession(), hasTranslationSession()]).toEqual([false, true])
    saveSession(session)
    clearTranslationSession()
    expect([hasSession(), hasTranslationSession()]).toEqual([true, false])
  })
  it('reopen only if the user was in them', () => {
    expect(initialView()).toBe('home')
    saveSession(session)
    saveTranslationSession(translation)
    expect(initialView()).toBe('practice')
    for (const [stored, expected] of [
      ['home', 'home'],
      ['progress', 'home'],
      ['practice', 'practice'],
      ['translate', 'translate'],
    ] as const) {
      saveView(stored)
      expect(initialView()).toBe(expected)
    }
    clearTranslationSession()
    expect(initialView()).toBe('home')
  })
  it('do not follow later changes of the selection', () => {
    const scope = copyScope(progress)
    progress.selectedTopics.push('later')
    expect(scope.selectedTopics).not.toContain('later')
    progress.selectedTopics.pop()
  })
})

describe('translation session', () => {
  const packet = { ids: ['trad-001', 'trad-002'], percents: [80], value: 'je', checked: false }
  const renderTranslate = () => renderToString(createSSRApp(TranslateView))

  it('round-trips and ends with the packet', () => {
    saveTranslationSession(packet)
    expect(loadTranslationSession()).toEqual(packet)
    clearSession()
    expect(hasTranslationSession()).toBe(false)
  })

  it('keeps the previous answer and offers to look at it again', async () => {
    saveTranslationSession(packet)
    expect(await renderTranslate()).not.toContain('Précédent')
    for (const state of [
      { ...packet, previous: '' },
      { ...packet, percents: [80, 0], checked: true, previous: "j'ai oublié" },
    ]) {
      saveTranslationSession(state)
      const before = JSON.stringify(progress)
      const html = await renderTranslate()
      expect(html).toContain('Précédent')
      expect(html).toContain('2 / 2')
      expect(loadTranslationSession()).toEqual(state)
      expect(JSON.stringify(progress)).toBe(before)
    }
  })

  it('takes the size from the settings, a running packet keeps its own', async () => {
    progress.settings.translationSize = 5
    expect(await renderTranslate()).toContain('1 / 5')
    progress.settings.translationSize = 20
    expect(await renderTranslate()).toContain('1 / 5')
    clearSession()
    expect(await renderTranslate()).toContain('1 / 20')
  })

  it('defaults to 10 sentences in saves without the setting', () => {
    const { translationSize, ...settings } = { ...emptyProgress().settings, sessionSize: 30 }
    expect(translationSize).toBe(10)
    const old = parseProgress(JSON.stringify({ ...emptyProgress(), settings }))
    expect(old.settings).toMatchObject({ sessionSize: 30, translationSize: 10 })
  })

  it('ignores states that cannot exist', () => {
    for (const patch of [{ percents: [1, 2] }, { percents: [], checked: true }, { ids: [1] }, { value: 1 },
      { previous: 1 }, { previous: 'x', percents: [] }, { previous: 'x', checked: true }]) {
      data.set('papote:translation', JSON.stringify({ ...packet, ...patch }))
      expect(hasTranslationSession(), JSON.stringify(patch)).toBe(false)
    }
  })
})
