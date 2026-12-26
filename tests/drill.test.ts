import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const { exercisesByTopic, topics } = await import('../src/lib/content')
const { buildDrill, drillCandidates, drillRules, exerciseRules, pickDrill } = await import('../src/lib/scheduler')
const { progress, recordAnswer, resetProgress } = await import('../src/lib/store')
const { dailyTotals } = await import('../src/lib/streak')

const determinants = exercisesByTopic.determinants
const conjugation = exercisesByTopic.conjugation
const correct = { result: 'correct' as const }
const wrong = { result: 'wrong' as const }

beforeEach(() => resetProgress())

describe('choosing drill exercises', () => {
  it('offers each rule once, the trap rule for a trap', () => {
    const ex = conjugation.find((e) => e.gaps.length === 1 && e.gaps[0].traps?.length)!
    const trap = ex.gaps[0].traps![0]
    expect(drillRules(ex, ['x'], [correct])).toEqual([ex.gaps[0].rule])
    expect(drillRules(ex, [trap.answers[0]], [{ result: 'trap', trap }])).toEqual([trap.rule])
    const two = determinants.find((e) => e.gaps.length === 2 && e.gaps[0].rule !== e.gaps[1].rule)!
    expect(drillRules(two, ['', ''], [correct, wrong])).toEqual(two.gaps.map((g) => g.rule))
  })

  it('maps display-only compound rules to the rule of the gap', () => {
    const ex = conjugation.find((e) => e.gaps.length === 1 && e.gaps[0].rule === 'pc-avoir')!
    const auxiliary = ex.gaps[0].answers[0].split(' ')[0]
    expect(drillRules(ex, [`${auxiliary} xyz`], [wrong])).toEqual(['pc-avoir'])
  })

  it('takes five different exercises of the rule, never an excluded one', () => {
    const [first] = drillCandidates(determinants, 'de-negation', [])
    const picked = pickDrill(drillCandidates(determinants, 'de-negation', [first.id]), progress, 0)
    expect(new Set(picked.map((e) => e.id)).size).toBe(5)
    expect(picked).not.toContain(first)
    expect(picked.every((e) => exerciseRules(e).includes('de-negation'))).toBe(true)
  })

  it('takes fewer when there are not enough', () => {
    const few = drillCandidates(determinants, 'de-negation', []).slice(0, 3)
    expect(pickDrill(few, progress, 0)).toHaveLength(3)
    expect(pickDrill([], progress, 0)).toEqual([])
  })
})

describe('mixing in neighbouring rules', () => {
  const questions = exercisesByTopic['mots-interrogatifs']
  const rule = 'quest-ce-qui-sujet'
  it('asks for other question words too', () => {
    for (let i = 0; i < 20; i++) {
      const picked = buildDrill(questions, rule, ['que-objet', 'qui-personne'], [], progress, 0)
      expect(new Set(picked.map((e) => e.id)).size).toBe(5)
      const has = (r: string) => picked.filter((e) => exerciseRules(e).includes(r)).length
      expect(has(rule)).toBe(3)
      expect(Math.min(has('que-objet'), has('qui-personne'))).toBeGreaterThanOrEqual(1)
    }
  })
  it('stays with the rule itself without neighbours', () => {
    const picked = buildDrill(determinants, 'partitif', [], [], progress, 0)
    expect(picked).toHaveLength(5)
    expect(picked.every((e) => exerciseRules(e).includes('partitif'))).toBe(true)
  })
  it('is set up for every rule with a single answer', () => {
    for (const t of topics) for (const r of t.rules) {
      const gaps = exercisesByTopic[t.id].flatMap((e) => e.gaps).filter((g) => g.rule === r.id)
      const answers = new Set(gaps.map((g) => g.answers[0].toLowerCase()))
      if (gaps.length && answers.size === 1) expect(r.contrast?.length, `${t.id}:${r.id}`).toBeGreaterThan(0)
    }
  })
})

describe('booking drill answers', () => {
  const key = 'determinants:de-negation'
  const drill = () => pickDrill(drillCandidates(determinants, 'de-negation', []), progress, 0)
  const answer = (ex: (typeof determinants)[number], result: typeof correct | typeof wrong) =>
    recordAnswer(ex, ex.gaps.map((g) => (g.rule === 'de-negation' ? result : correct)), false, 1000, 'de-negation')

  it('leaves the rule unchanged after five right answers but counts the exercises', () => {
    const state = { box: 1, due: 5, correct: 3, wrong: 2, lastCorrectExercise: 'x', updated: 5 }
    progress.rules[key] = { ...state }
    const before = Object.values(dailyTotals(progress.days)).reduce((a, b) => a + b, 0)
    const picked = drill()
    for (const ex of picked) answer(ex, correct)
    expect(progress.rules[key]).toEqual(state)
    expect(Object.values(dailyTotals(progress.days)).reduce((a, b) => a + b, 0)).toBe(before + 5)
    expect(progress.recent).toEqual(picked.map((e) => e.id))
    expect(picked.every((e) => progress.exercises[e.id].seen === 1)).toBe(true)
  })

  it('does not create a state for a rule never practised', () => {
    answer(drill()[0], correct)
    expect(progress.rules[key]).toBeUndefined()
  })

  it('demotes the rule on a mistake', () => {
    progress.rules[key] = { box: 4, due: 9e9, correct: 4, wrong: 0 }
    answer(drill()[0], wrong)
    expect(progress.rules[key]).toMatchObject({ box: 2, due: 1000, wrong: 1 })
  })

  it('still promotes the other rules of the exercise', () => {
    const ex = determinants.find((e) => e.gaps.length === 2 && e.gaps[0].rule !== e.gaps[1].rule)!
    const [drilled, other] = ex.gaps.map((g) => g.rule)
    recordAnswer(ex, [correct, correct], false, 1000, drilled)
    expect(progress.rules[`determinants:${drilled}`]).toBeUndefined()
    expect(progress.rules[`determinants:${other}`].box).toBe(1)
  })

  it('does not promote a drilled trap rule through a right gap', () => {
    const ex = conjugation.find((e) => e.gaps.length === 1 && e.gaps[0].traps?.[0].rule === 'choix-futur')!
    recordAnswer(ex, [correct], false, 1000, 'choix-futur')
    expect(progress.rules['conjugation:choix-futur']).toBeUndefined()
    expect(progress.rules[`conjugation:${ex.gaps[0].rule}`].box).toBe(1)
  })
})
