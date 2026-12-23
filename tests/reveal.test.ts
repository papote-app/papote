import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const { exercisesByTopic, gapHint, hasTenseChoice } = await import('../src/lib/content')
const { progress, recordAnswer, resetProgress } = await import('../src/lib/store')

const find = (id: string) => exercisesByTopic.conjugation.find((e) => e.id === id)!
const futur = find('conj-131')
const box = (rule: string) => progress.rules[`conjugation:${rule}`]?.box

describe('revealing the tense', () => {
  beforeEach(() => resetProgress())

  it('names the tense only after revealing', () => {
    expect(gapHint(futur, 0)).toBe('regnen · futur')
    expect(gapHint(futur, 0, true)).toBe('regnen · futur proche')
  })

  it('credits conjugation and tense choice without the hint', () => {
    recordAnswer(futur, [{ result: 'correct' }])
    expect(box('futur-proche')).toBe(1)
    expect(box('choix-futur')).toBe(1)
  })

  it('credits only the conjugation with the hint', () => {
    recordAnswer(futur, [{ result: 'correct' }], true)
    expect(box('futur-proche')).toBe(1)
    expect(box('choix-futur')).toBeUndefined()
  })

  it('does not credit the choice when the form is wrong', () => {
    recordAnswer(futur, [{ result: 'wrong' }])
    expect(box('futur-proche')).toBe(0)
    expect(box('choix-futur')).toBeUndefined()
  })

  it('still books the wrong tense as a mistake after revealing', () => {
    recordAnswer(futur, [{ result: 'trap', trap: futur.gaps[0].traps![0] }], true)
    expect(progress.rules['conjugation:choix-futur'].wrong).toBe(1)
    expect(box('futur-proche')).toBeUndefined()
  })

  it('offers no choice where the tense is always shown', () => {
    expect(hasTenseChoice(find('conj-198'), 0)).toBe(false)
  })
})
