import { describe, expect, it } from 'vitest'
import { checkGap, COMPOUND_RULES, compoundMessage, diagnoseCompound, ruleToReview } from '../src/lib/checker'
import { exercisesByTopic } from '../src/lib/content'
import type { Gap } from '../src/types'

const pc = (rule: string, ...answers: string[]): Gap => ({ answers, rule, tags: { tense: 'passe-compose' } })
const fp = (...answers: string[]): Gap => ({ answers, rule: 'futur-proche', tags: { tense: 'futur-proche' } })
const wrong = (input: string, gap: Gap) => diagnoseCompound(input, gap)?.wrong
const review = (input: string, gap: Gap) => ruleToReview(input, gap, checkGap(input, gap))

const mange = pc('pc-avoir', 'a mangé')
const arrives = pc('pc-etre', 'sommes arrivés', 'sommes arrivées')
const levee = pc('pc-pronominal', "s'est levée")
const mis = pc('pc-participe-irr', 'a mis')

describe('diagnoseCompound', () => {
  it('finds a wrong participle after the right auxiliary', () => {
    expect(diagnoseCompound('A  mangi', mange)).toMatchObject({ wrong: 'participle', right: 'a', given: 'mangi' })
    expect(wrong('s’est levu', levee)).toBe('participle')
    expect(wrong('a manger', mange)).toBe('participle')
  })
  it('finds a wrong auxiliary or pronoun', () => {
    expect(wrong('est mangé', mange)).toBe('auxiliary')
    expect(wrong("s'a levée", levee)).toBe('auxiliary')
    expect(wrong('est levée', levee)).toBe('auxiliary')
    expect(wrong('sont arrivées', arrives)).toBe('auxiliary')
  })
  it('finds a missing part', () => {
    expect(diagnoseCompound('a', mange)).toMatchObject({ wrong: 'participle', given: '' })
    expect(diagnoseCompound('me suis', pc('pc-pronominal', 'me suis énervé'))).toMatchObject({ wrong: 'participle', given: '' })
    expect(diagnoseCompound('mangé', mange)).toMatchObject({ wrong: 'auxiliary', given: '' })
  })
  it('separates agreement from other participle mistakes', () => {
    expect(wrong('sommes arrivé', arrives)).toBe('agreement')
    expect(wrong("s'est levé", levee)).toBe('agreement')
    expect(wrong('a mangée', mange)).toBe('agreement')
    expect(wrong('a mise', mis)).toBe('agreement')
    expect(wrong('a mi', mis)).toBe('participle')
    expect(wrong("s'est mis", pc('pc-pronominal', "s'est mise"))).toBe('agreement')
    expect(wrong('se sont endormi', pc('pc-pronominal', 'se sont endormis'))).toBe('agreement')
  })
  it('handles futur proche', () => {
    const lever = fp('vas te lever')
    expect(diagnoseCompound('vas se lever', lever)).toMatchObject({ wrong: 'infinitive', right: 'vas', given: 'se lever' })
    expect(wrong('va te lever', lever)).toBe('auxiliary')
    expect(wrong('te lever', lever)).toBe('auxiliary')
    expect(wrong('va mangé', fp('va manger'))).toBe('infinitive')
  })
  it('stays silent when both parts are wrong, for other results and for other tenses', () => {
    expect(wrong('est mangi', mange)).toBeUndefined()
    expect(wrong('', mange)).toBeUndefined()
    expect(wrong('a mangé', mange)).toBeUndefined()
    expect(wrong('a mange', mange)).toBeUndefined()
    expect(wrong('mangeait', { ...mange, traps: [{ answers: ['mangeait'], rule: 'choix' }] })).toBeUndefined()
    expect(wrong('a mangi', { ...mange, tags: { tense: 'present' } })).toBeUndefined()
    expect(wrong('a mangi', { ...mange, tags: undefined })).toBeUndefined()
  })
  it('recognises both halves of every passé composé answer in the content', () => {
    const gaps = exercisesByTopic.conjugation.flatMap((e) => e.gaps).filter((g) => g.tags?.tense === 'passe-compose')
    expect(gaps.length).toBeGreaterThan(0)
    for (const gap of gaps) {
      for (const answer of gap.answers) {
        const i = answer.lastIndexOf(' ')
        expect(wrong(`${answer.slice(0, i)} xyz`, gap), answer).toBe('participle')
        expect(wrong(`xyz ${answer.slice(i + 1)}`, gap), answer).toBe('auxiliary')
      }
    }
  })
})

describe('ruleToReview', () => {
  it('replaces the auxiliary rule only when the auxiliary was right', () => {
    expect(review('a mangi', mange)).toBe('compound-participle')
    expect(review('a mangée', mange)).toBe('compound-agreement')
    expect(review('va mangé', fp('va manger'))).toBe('compound-infinitive')
    expect(review('est mangé', mange)).toBe('pc-avoir')
    expect(review('est mangi', mange)).toBe('pc-avoir')
  })
  it('explains the participle when only its accent is missing', () => {
    expect(review('a mange', mange)).toBe('compound-participle')
    expect(review('à mangé', mange)).toBe('pc-avoir')
    expect(review("s'est levee", levee)).toBe('compound-participle')
    expect(review('a ouvért', pc('pc-participe-irr', 'a ouvert'))).toBe('pc-participe-irr')
  })
  it('keeps the irregular participle rule unless the auxiliary was the problem', () => {
    expect(review('a metté', mis)).toBe('pc-participe-irr')
    expect(review('est mis', mis)).toBe('pc-avoir')
    expect(review('a mise', mis)).toBe('compound-agreement')
  })
  it('has bilingual texts', () => {
    for (const r of Object.values(COMPOUND_RULES)) {
      for (const s of [r.label.fr, r.label.de, r.explanation.fr, r.explanation.de]) expect(s).not.toBe('')
    }
  })
})

describe('compoundMessage', () => {
  const msg = (input: string, gap: Gap) => compoundMessage(diagnoseCompound(input, gap)!)
  it('names the right and the wrong part', () => {
    expect(msg('a mangi', mange)).toBe("L'auxiliaire « a » est juste, mais le participe est faux : « mangi ».")
    expect(msg('est mangé', mange)).toBe("Le participe « mangé » est juste, mais l'auxiliaire est faux : « est ».")
    expect(msg('mangé', mange)).toBe("Le participe « mangé » est juste, mais il manque l'auxiliaire.")
    expect(msg('va te lever', fp('vas te lever'))).toBe("L'infinitif « te lever » est juste, mais la forme d'aller est fausse : « va ».")
  })
})
