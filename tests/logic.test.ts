import { describe, expect, it } from 'vitest'
import { checkAnswer, checkGap, gapsToCheck } from '../src/lib/checker'
import { applyResult, BOX_INTERVALS, rulePriority } from '../src/lib/srs'
import { buildPool, matchesFilters, pickExercise } from '../src/lib/scheduler'
import { parseText } from '../src/lib/content'
import { emptyProgress } from '../src/lib/storage'
import type { LoadedExercise, Topic } from '../src/types'

describe('gapsToCheck', () => {
  const ok = { result: 'correct' as const }
  it('takes the filled open gaps and leaves the empty focused one', () => {
    expect(gapsToCheck(['au', '', 'en'], [null, null, null], 1)).toEqual([0, 2])
    expect(gapsToCheck(['au', 'en'], [ok, null], 1)).toEqual([1])
  })
  it('gives up on the focused gap only if nothing is filled', () => {
    expect(gapsToCheck(['', ' '], [null, null], 1)).toEqual([1])
    expect(gapsToCheck(['au', ''], [ok, null], 0)).toEqual([])
  })
})

describe('checkAnswer', () => {
  it('ignores punctuation around the answer', () => {
    for (const typed of ['avion.', 'avion !', '« avion »', ' avion, ', 'avion…']) expect(checkAnswer(typed, ['avion']), typed).toBe('correct')
    expect(checkAnswer("à l'", ["à l'"])).toBe('correct')
    expect(checkAnswer('été.', ['ete'])).toBe('accent')
    expect(checkAnswer('.', ['avion'])).toBe('wrong')
  })
  it('accepts case, spacing and apostrophe variants', () => {
    expect(checkAnswer('  AU ', ['au'])).toBe('correct')
    expect(checkAnswer('à l’', ["à l'"])).toBe('correct')
    expect(checkAnswer('à  la', ['à la'])).toBe('correct')
    expect(checkAnswer('En', ['en'])).toBe('correct')
  })
  it('flags accent-only mistakes separately', () => {
    expect(checkAnswer('a', ['à'])).toBe('accent')
    expect(checkAnswer("a l'", ["à l'"])).toBe('accent')
    expect(checkAnswer('coeur', ['cœur'])).toBe('accent')
  })
  it('rejects wrong and empty answers', () => {
    expect(checkAnswer('en', ['au'])).toBe('wrong')
    expect(checkAnswer('', ['au'])).toBe('wrong')
  })
  it('accepts any listed alternative', () => {
    expect(checkAnswer('pour', ['dans', 'pour'])).toBe('correct')
  })
})

describe('applyResult', () => {
  const now = 1_000_000
  it('promotes only when correct in a different exercise', () => {
    let s = applyResult(undefined, 'correct', 'a', now)
    expect(s.box).toBe(1)
    s = applyResult(s, 'correct', 'a', now)
    expect(s.box).toBe(1)
    s = applyResult(s, 'correct', 'b', now)
    expect(s.box).toBe(2)
    expect(s.due).toBe(now + BOX_INTERVALS[2])
  })
  it('demotes by two boxes on any mistake, accent and trap included', () => {
    for (const result of ['wrong', 'accent', 'trap'] as const) {
      expect(applyResult({ box: 5, due: 0, correct: 9, wrong: 0 }, result, 'x', now).box).toBe(3)
    }
    expect(applyResult({ box: 1, due: 0, correct: 1, wrong: 0 }, 'wrong', 'x', now).box).toBe(0)
    let s = { box: 4, due: 0, correct: 5, wrong: 0 }
    s = applyResult(s, 'accent', 'x', now)
    expect(s.box).toBe(2)
    expect(s.due).toBe(now)
    expect(s.wrong).toBe(1)
  })
  it('gives mastered rules low but non-zero priority', () => {
    expect(rulePriority(undefined, now)).toBe(1)
    const p = rulePriority({ box: 5, due: now + 1, correct: 9, wrong: 0 }, now)
    expect(p).toBeGreaterThan(0)
    expect(p).toBeLessThan(0.1)
  })
})

describe('pickExercise', () => {
  const ex = (id: string, rule: string): LoadedExercise => ({
    id, topic: 't', text: '{0}', gaps: [{ answers: ['x'], rule }], translation: '',
  })
  it('prefers due rules over mastered ones', () => {
    const pool = [ex('a', 'known'), ex('b', 'new')]
    const progress = emptyProgress()
    progress.rules['t:known'] = { box: 5, due: Date.now() + 1e9, correct: 10, wrong: 0 }
    const counts = { a: 0, b: 0 }
    let seed = 1
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < 1000; i++) counts[pickExercise(pool, progress, Date.now(), rnd)!.id as 'a' | 'b']++
    expect(counts.b).toBeGreaterThan(counts.a * 10)
    expect(counts.a).toBeGreaterThan(0)
  })
  it('does not repeat the last exercise when alternatives exist', () => {
    const pool = [ex('a', 'r'), ex('b', 'r')]
    const progress = emptyProgress()
    progress.recent = ['a']
    for (let i = 0; i < 50; i++) expect(pickExercise(pool, progress, 0)!.id).toBe('b')
  })
})

describe('parseText', () => {
  it('protects French punctuation spacing', () => {
    expect(parseText('Tu viens {0} Lyon ?')).toEqual([
      { kind: 'text', value: 'Tu viens ' },
      { kind: 'gap', index: 0 },
      { kind: 'text', value: ' Lyon\u00a0?' },
    ])
  })
  it('splits text and gaps, including gaps glued to words', () => {
    expect(parseText("Il est {0}hôpital, {1} Paris.")).toEqual([
      { kind: 'text', value: 'Il est ' },
      { kind: 'gap', index: 0 },
      { kind: 'text', value: 'hôpital, ' },
      { kind: 'gap', index: 1 },
      { kind: 'text', value: ' Paris.' },
    ])
  })
})

describe('checkGap traps', () => {
  const gap = { answers: ['suis sorti', 'suis sortie'], rule: 'pc-etre', traps: [{ answers: ['sortais'], rule: 'choix' }] }
  it('detects the right form of the wrong tense', () => {
    expect(checkGap('sortais', gap)).toEqual({ result: 'trap', trap: gap.traps[0] })
    expect(checkGap('sortáis', gap).result).toBe('trap')
  })
  it('keeps correct, accent and plain wrong results', () => {
    expect(checkGap('suis sortie', gap).result).toBe('correct')
    expect(checkGap('suis sortì', gap).result).toBe('accent')
    expect(checkGap('sortirai', gap).result).toBe('wrong')
    expect(checkGap('', gap).result).toBe('wrong')
  })
})

describe('filters', () => {
  const topic: Topic = {
    id: 'conj', title: '', description: '', rules: [],
    filters: [{ id: 'tense', label: '', options: [{ id: 'present', label: '' }, { id: 'imparfait', label: '' }] }],
  }
  const ex = (id: string, ...tenses: string[]): LoadedExercise => ({
    id, topic: 'conj', text: tenses.map((_, i) => `{${i}}`).join(' '), translation: '',
    gaps: tenses.map((t) => ({ answers: ['x'], rule: 'r', tags: { tense: t } })),
  })
  it('defaults to all options and narrows by selection', () => {
    const progress = emptyProgress()
    progress.selectedTopics = ['conj']
    expect(matchesFilters(ex('a', 'imparfait'), topic, progress)).toBe(true)
    progress.settings.filters = { conj: { tense: ['present'] } }
    expect(matchesFilters(ex('a', 'imparfait'), topic, progress)).toBe(false)
    expect(matchesFilters(ex('b', 'present'), topic, progress)).toBe(true)
    expect(matchesFilters(ex('c', 'present', 'imparfait'), topic, progress)).toBe(false)
  })
  it('only pools selected topics', () => {
    const progress = emptyProgress()
    const all = { conj: [ex('a', 'present')] }
    expect(buildPool([topic], all, progress)).toHaveLength(0)
    progress.selectedTopics = ['conj']
    expect(buildPool([topic], all, progress)).toHaveLength(1)
  })
})

import { exercisesByTopic, exerciseNotes, gapHint } from '../src/lib/content'

describe('tense labels', () => {
  it('appends the tense group to the hint and adds the past note once', () => {
    const ex = exercisesByTopic.conjugation.find((e) => e.id === 'conj-116')!
    expect(ex.gaps.map((_, i) => gapHint(ex, i))).toEqual(['ankommen · passé', 'machen · passé', 'aufbauen · présent'])
    expect(exerciseNotes(ex)).toEqual(['Passé\u00a0: choisis entre passé composé et imparfait.'])
  })
  it('shows no note for present-only exercises and nothing for topics without labels', () => {
    expect(exerciseNotes(exercisesByTopic.conjugation.find((e) => e.id === 'conj-001')!)).toEqual([])
    const prep = exercisesByTopic.prepositions[0]
    expect(gapHint(prep, 0)).toBe(prep.gaps[0].hint ?? '')
  })
})
