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
  clearSession, hasSession, initialView, loadSession, saveSession, saveView,
} = await import('../src/lib/session')
const { copyScope, isTranslationTurn, TRANSLATION_TOPIC } = await import('../src/lib/scheduler')
const { exercisesByTopic, topics } = await import('../src/lib/content')
const { clearSynced, progress, replaceProgress, resetProgress, syncTopics } = await import('../src/lib/store')
const { emptyProgress } = await import('../src/lib/storage')
const PracticeView = (await import('../src/components/PracticeView.vue')).default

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
const render = (only?: string) => renderToString(createSSRApp(PracticeView, { only }))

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
  it('keeps partly checked gaps and rejects broken ones', () => {
    const two = { ...session, values: ['a', ''] }
    const partial = [{ result: 'correct' as const }, null]
    saveSession({ ...two, partial })
    expect(loadSession()?.partial).toEqual(partial)
    for (const bad of [[null], [partial[0], partial[0]], [{ result: 'x' }, null], 'x']) {
      saveSession({ ...two, partial: bad as never })
      expect(loadSession()).toBeNull()
    }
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
        { history: {} },
        { history: [{ exercise: 'x', values: ['a'], checks: null }] },
        { queue: ['x'] },
        { drill: 1 },
        { only: 1 },
        { percents: ['x'] },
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
  it('lets the user browse the answered exercises that still exist', async () => {
    const done = { exercise: ex.id, values: ['x'], checks: [{ result: 'wrong' as const }], revealed: true }
    expect(await render()).not.toContain('Exercice précédent')
    saveSession({ ...session, history: [done, done] })
    expect(await render()).toContain('Exercice précédent')
    expect(loadSession()!.history).toEqual([done, done])
    saveSession({ ...session, history: [{ ...done, exercise: 'gone' }] })
    expect(await render()).not.toContain('Exercice précédent')
  })
  it('takes over the last answer of packets from older versions', async () => {
    saveSession({ ...session, previous: { exercise: ex.id, values: ['x'], checks: [{ result: 'wrong' }] } })
    expect(await render()).toContain('Exercice précédent')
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
  it('reopen only if the user was in them', () => {
    expect(initialView()).toBe('home')
    saveSession(session)
    expect(initialView()).toBe('practice')
    for (const [stored, expected] of [['home', 'home'], ['progress', 'home'], ['practice', 'practice']] as const) {
      saveView(stored)
      expect(initialView()).toBe(expected)
    }
  })
  it('do not follow later changes of the selection', () => {
    const scope = copyScope(progress)
    progress.selectedTopics.push('later')
    expect(scope.selectedTopics).not.toContain('later')
    progress.selectedTopics.pop()
  })
})

describe('translations in a packet', () => {
  const scope = { selectedTopics: [TRANSLATION_TOPIC], settings: { filters: {} } }
  const packet = {
    ...session, exercise: 'trad-002', values: ['je'], gapsTotal: 0, gapsCorrect: 0, missed: {}, percents: [80, 100, 60], scope,
  }

  it('get the share of one topic, and everything if nothing else fits', () => {
    const mixed = { ...scope, selectedTopics: ['a', 'b', 'c', TRANSLATION_TOPIC] }
    expect(isTranslationTurn(mixed, 50, () => 0.24)).toBe(true)
    expect(isTranslationTurn(mixed, 50, () => 0.26)).toBe(false)
    expect(isTranslationTurn(mixed, 0, () => 0.9)).toBe(true)
    expect(isTranslationTurn(scope, 0, () => 0.9)).toBe(true)
    expect(isTranslationTurn({ ...scope, selectedTopics: ['a'] }, 0, () => 0)).toBe(false)
  })
  it('resume with the typed text', async () => {
    saveSession(packet)
    const html = await render()
    expect(html).toContain('4 / 10')
    expect(html).toContain('je</textarea>')
    expect(loadSession()).toEqual(packet)
  })
  it('are not booked again after a reload', async () => {
    const checked = { ...packet, done: 4, percents: [80, 100, 60, 0], checks: [{ result: 'wrong' as const }] }
    saveSession(checked)
    const before = JSON.stringify(progress)
    expect(await render()).toContain('Suivant')
    expect(JSON.stringify(progress)).toBe(before)
    expect(loadSession()).toEqual(checked)
  })
  it('can be looked at again', async () => {
    saveSession({ ...session, history: [{ exercise: 'trad-001', values: ['x'], checks: [{ result: 'wrong' }] }] })
    expect(await render()).toContain('Exercice précédent')
  })
  it('show their average instead of a gap tally', async () => {
    saveSession({ ...packet, exercise: 'gone', done: 10, shown: 10, checks: [{ result: 'wrong' }] })
    const html = await render()
    expect(html).toContain('80\u00a0% en moyenne')
    expect(html).not.toContain('class="tally"')
    expect(html).not.toContain('Sans faute')
  })
})

describe('packet for a single topic', () => {
  it('ignores the selection and leaves it alone', async () => {
    const selected = [...progress.selectedTopics]
    await render('pronoms-relatifs')
    expect(loadSession()).toMatchObject({ only: 'pronoms-relatifs', scope: { selectedTopics: ['pronoms-relatifs'] } })
    expect(loadSession()!.exercise).toMatch(/^rel-/)
    expect(progress.selectedTopics).toEqual(selected)
  })
  it('works for translations', async () => {
    await render(TRANSLATION_TOPIC)
    expect(loadSession()!.exercise).toMatch(/^trad-/)
  })
})
