import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const { exercisesByTopic, gapHint, topics } = await import('../src/lib/content')
const { buildPool, drillCandidates } = await import('../src/lib/scheduler')

const topic = topics.find((t) => t.id === 'determinants')!
const exercises = exercisesByTopic.determinants
const options = topic.filters![0].options.map((o) => o.id)
const pool = (filters: Record<string, Record<string, string[]>>) =>
  buildPool([topic], exercisesByTopic, { selectedTopics: ['determinants'], settings: { filters } })

describe('rubriques of the determinants', () => {
  it('puts every rule into exactly one rubrique', () => {
    for (const rule of topic.rules) {
      const tags = exercises.flatMap((ex) => ex.gaps).filter((g) => g.rule === rule.id).map((g) => g.tags?.rubrique)
      expect(new Set(tags).size, rule.id).toBe(1)
    }
  })

  it('offers everything to settings saved before the filter existed', () => {
    expect(pool({ conjugation: { tense: ['present'] } })).toHaveLength(exercises.length)
  })

  it('keeps enough exercises and every rule reachable with a single rubrique', () => {
    for (const option of options) {
      const alone = pool({ determinants: { rubrique: [option] } })
      expect(alone.length, option).toBeGreaterThanOrEqual(15)
      const rules = new Set(exercises.flatMap((ex) => ex.gaps).filter((g) => g.tags?.rubrique === option).map((g) => g.rule))
      for (const rule of rules) expect(drillCandidates(alone, rule, []).length, rule).toBeGreaterThanOrEqual(4)
    }
  })

  it('never shows the rubrique in a gap hint', () => {
    for (const ex of exercises) ex.gaps.forEach((g, i) => expect(gapHint(ex, i)).toBe(g.hint ?? ''))
  })
})
