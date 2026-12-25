import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const { exercisesByTopic } = await import('../src/lib/content')
const { pickExercise, pickMissed, RETRY_GAP } = await import('../src/lib/scheduler')
const { isStarted, progress, recordAnswer, recordTranslation, resetProgress, resetRules, revision, syncedPart } = await import('../src/lib/store')
const ProgressView = (await import('../src/components/ProgressView.vue')).default

const pool = exercisesByTopic.prepositions.filter((e) => e.gaps.length === 1)
const [missed] = pool
const key = `prepositions:${missed.gaps[0].rule}`
const others = pool.filter((e) => e.gaps[0].rule !== missed.gaps[0].rule).slice(0, RETRY_GAP)
const answer = (ex: (typeof pool)[number], result: 'correct' | 'wrong') => recordAnswer(ex, [{ result }], false, 1000)
const pick = (translationIds: string[] = []) => pickMissed(pool, translationIds, progress, () => 0.49)

beforeEach(() => resetProgress())

describe('missed exercises', () => {
  it('come back after a few others until they are right', () => {
    answer(missed, 'wrong')
    others.forEach((ex, i) => {
      expect(pick(), `after ${i}`).toBeUndefined()
      answer(ex, 'correct')
    })
    expect(pick()).toBe(missed.id)
    expect(pickMissed(pool, [], progress, () => 0.5)).toBeUndefined()
    expect(pickExercise(pool, progress, 1000)).not.toBe(missed)
    answer(missed, 'correct')
    expect(progress.retry).toEqual([])
  })
  it('are not repeated early when the rule was already learned', () => {
    progress.rules[key] = { box: 4, due: 0, correct: 5, wrong: 0, updated: 1 }
    answer(missed, 'wrong')
    expect(progress.rules[key].box).toBe(2)
    expect(progress.retry).toEqual([])
  })
  it('stop once the rule is learned with other sentences', () => {
    answer(missed, 'wrong')
    others.forEach((ex) => answer(ex, 'correct'))
    progress.rules[key].box = 1
    expect(pick()).toBeUndefined()
  })
  it('stay out of packets without their topic', () => {
    answer(missed, 'wrong')
    others.forEach((ex) => answer(ex, 'correct'))
    expect(pickMissed(exercisesByTopic.adverbes, [], progress, () => 0)).toBeUndefined()
  })
  it('include sentences translated below 60 %, if translations are selected', () => {
    recordTranslation('trad-001', [], 60)
    expect(progress.retry).toEqual([])
    recordTranslation('trad-001', [], 59)
    others.slice(1).forEach((ex) => answer(ex, 'correct'))
    expect(pick(['trad-001'])).toBeUndefined()
    answer(others[0], 'correct')
    expect(pick(['trad-001'])).toBe('trad-001')
    expect(pick()).toBeUndefined()
    resetRules([key])
    expect(progress.retry).toEqual(['trad-001'])
    recordTranslation('trad-001', [], 85)
    expect(progress.retry).toEqual([])
  })
})

describe('resetting single rules', () => {
  it('makes only the given rules new, newer than the synced state', () => {
    answer(missed, 'wrong')
    others.forEach((ex) => answer(ex, 'correct'))
    const other = `prepositions:${others[0].gaps[0].rule}`
    const before = revision.value
    const days = JSON.stringify(progress.days)
    resetRules([key], 2000)
    expect(syncedPart().rules[key]).toEqual({ box: 0, due: 0, correct: 0, wrong: 0, updated: 2000 })
    expect([isStarted(key), isStarted(other)]).toEqual([false, true])
    expect(progress.retry).toEqual([])
    expect(revision.value).toBeGreaterThan(before)
    expect(JSON.stringify(progress.days)).toBe(days)
  })
  it('adds nothing for rules without progress', () => {
    resetRules([key], 2000)
    expect(progress.rules).toEqual({})
  })
  it('is offered only where there is progress', async () => {
    const buttons = async () => (await renderToString(createSSRApp(ProgressView))).split('class="reset"').length - 1
    expect(await buttons()).toBe(0)
    answer(missed, 'wrong')
    expect(await buttons()).toBe(2)
    resetRules([key])
    expect(await buttons()).toBe(0)
  })
})
