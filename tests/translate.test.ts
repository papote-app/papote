import { describe, expect, it, vi } from 'vitest'

vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const { topics } = await import('../src/lib/content')
const { display, evaluate, expand, findTranslation, otherSolutions, pickTranslations, translations } = await import('../src/lib/translate')
const { conjugate, isKnownVerb, rulesFor } = await import('../src/lib/verbs')
const { progress, recordTranslation, resetProgress } = await import('../src/lib/store')

const bySource = (s: string) => translations.find((t) => t.source.includes(s))!
const key = bySource('Schlüssel')
const note = (input: string, ex = key, word?: string) =>
  evaluate(input, ex).units.find((u) => (word ? u.text === word : u.note))?.note
const ruleKeys = new Set(topics.flatMap((t) => t.rules.map((r) => `${t.id}:${r.id}`)))

describe('conjugator', () => {
  it.each([
    ['manger', 'present', 4, 'mangeons'],
    ['manger', 'imparfait', 1, 'mangeais'],
    ['manger', 'imparfait', 4, 'mangions'],
    ['être', 'imparfait', 1, 'étais'],
    ['se lever', 'present', 1, 'me lève'],
    ['se lever', 'futur-proche', 2, 'vas te lever'],
    ["s'aider", 'present', 1, "m'aide"],
    ['vendre', 'present', 3, 'vend'],
    ['vendre', 'futur-simple', 6, 'vendront'],
    ['préférer', 'conditionnel-present', 1, 'préférerais'],
  ] as const)('%s %s %i', (lemma, tense, person, form) => expect(conjugate(lemma, tense, person)).toBe(form))

  it('agrees the participle and skips persons that do not exist', () => {
    expect(conjugate('aller', 'passe-compose', 3, 'fp')).toBe('est allées')
    expect(conjugate('pleuvoir', 'present', 1)).toBe('')
  })
})

describe('translation content', () => {
  it.each(translations.map((t) => [t.id, t] as const))('%s: every stored solution scores 100 %%', (_, t) => {
    expect(t.verbs.flat().every((v) => isKnownVerb(v.lemma))).toBe(true)
    const all = expand(t)
    expect(all.length).toBeLessThanOrEqual(200)
    for (const units of all) {
      const text = display(units, t.source)
      expect([text, evaluate(text, t).percent]).toEqual([text, 100])
      expect(text).not.toMatch(/undefined|[{}[\]|/]/)
    }
    for (const r of Object.values(t.rules ?? {})) expect(ruleKeys).toContain(r)
    for (const v of t.verbs.flat()) for (const r of rulesFor(v.lemma, v.tense)) expect(ruleKeys).toContain(`conjugation:${r}`)
  })

  it('books the conditionnel of -er verbs like their futur', () => {
    expect(rulesFor('acheter', 'conditionnel-present')).toEqual(['conditionnel-orth'])
    expect(rulesFor('parler', 'conditionnel-present')).toEqual(['conditionnel-reg'])
    expect(rulesFor('venir', 'conditionnel-present')).toEqual(['conditionnel-irr'])
  })
})

describe('partial points', () => {
  it('ignores case, punctuation and a missing full stop', () => {
    expect(evaluate("j’ai oublié ma clé dans le train", key).percent).toBe(100)
  })

  it('gives nothing for empty input', () => {
    const e = evaluate('  ', key)
    expect(e.percent).toBe(0)
    expect(e.units.every((u) => u.note === 'manque')).toBe(true)
  })

  it('halves typos but treats another real form as a grammar mistake', () => {
    expect(note("J'ai oublié ma clé dans le trian")).toBe('orthographe')
    expect(note("J'ai oublie ma clé dans le train")).toContain('participe est faux')
  })

  it('allows a missing accent on top of a typo', () => {
    const e = evaluate("Il n'a dit la veritée à personne.", findTranslation('trad-040')!)
    expect(e.units.find((u) => u.text === 'vérité')).toMatchObject({ given: 'veritée', earned: 1, note: 'orthographe' })
  })

  it('names the wrong half of a verb form', () => {
    expect(note("J'oubliais ma clé dans le train")).toBe('bon verbe, mauvais temps')
    expect(note("Je suis oublié ma clé dans le train")).toBeTruthy()
    expect(note("J'a oublié ma clé dans le train")).toBe('bon temps, mauvaise personne')
    expect(note("J'oublier ma clé dans le train")).toBe('bon verbe, mais pas conjugué')
  })

  it('sees a missing reflexive pronoun and a wrong auxiliary', () => {
    expect(evaluate('Mes parents ont rencontré en vacances', bySource('kennengelernt')).units.find((u) => u.note)).toMatchObject({
      earned: 2, note: 'il manque le pronom réfléchi',
    })
    const e = evaluate('Nous avons allé au travail à vélo', bySource('Fahrrad'))
    expect(e.solution).toMatch(/^Nous /)
    expect(e.units.filter((u) => u.note)).toMatchObject([{ earned: 2, note: "bon verbe, mais l'auxiliaire est faux" }])
  })

  it('shows commas and the gender the user chose', () => {
    expect(evaluate("j'étais fatiguée donc je suis restée chez moi", bySource('müde'))).toMatchObject({
      percent: 100, solution: "J'étais fatiguée, donc je suis restée chez moi.",
    })
  })

  it('keeps the noun when only the article is wrong', () => {
    const e = evaluate("J'ai oublié mon clé dans le train", key)
    expect(e.units.find((u) => u.text === 'clé')!.earned).toBe(2)
    expect(e.units.find((u) => u.text === 'ma')).toMatchObject({ earned: 0, note: 'genre ou nombre faux' })
    expect(e.percent).toBeGreaterThan(80)
  })

  it('gives half for a word in the wrong place', () => {
    const ex = bySource('Großmutter')
    expect(evaluate('Ma grand-mère nous racontait des histoires souvent', ex).units.find((u) => u.text === 'souvent')).toMatchObject({
      earned: 1, note: 'mauvaise place',
    })
  })

  it('charges extra words, so stuffing does not pay', () => {
    const right = "J'ai oublié ma clé dans le train"
    expect(evaluate(`${right} le la les un une`, key).percent).toBeLessThan(70)
    expect(evaluate(`${right} bleu`, key)).toMatchObject({ extras: ['bleu'] })
  })

  it('accepts inserted adverbs and reports them when missing', () => {
    const ex = bySource('geantwortet')
    expect(evaluate('As-tu déjà répondu à ta mère ?', ex).percent).toBe(100)
    expect(evaluate('Tu as répondu à ta mère ?', ex).units.some((u) => u.note.includes('déjà'))).toBe(true)
  })

  it('offers other accepted sentences', () => {
    const e = evaluate('Nous allons au cinéma demain', bySource('Kino'))
    expect(e.percent).toBe(100)
    const others = otherSolutions(bySource('Kino'), e.solution)
    expect(others).toHaveLength(3)
    expect(others).not.toContain(e.solution)
  })
})

describe('progress', () => {
  it('credits right parts and never lowers a rule', () => {
    resetProgress()
    const e = evaluate("J'ai oublié ma clé dans le train", key)
    recordTranslation(key.id, e.rules, e.percent)
    expect(progress.rules['conjugation:pc-avoir'].box).toBe(1)
    const before = JSON.stringify(progress.rules)
    recordTranslation(key.id, evaluate('bla bla', key).rules, 0)
    expect(JSON.stringify(progress.rules)).toBe(before)
    expect(progress.exercises[key.id].seen).toBe(2)
  })

  it('prefers sentences not seen yet', () => {
    const seen = Object.fromEntries(translations.slice(0, -5).map((t) => [t.id, { seen: 1, lastSeen: 1 }]))
    expect(pickTranslations(seen, 5).sort()).toEqual(translations.slice(-5).map((t) => t.id).sort())
  })

  it('fills packets of 20 with the sentences not seen for the longest time', () => {
    const seen: Record<string, { seen: number; lastSeen: number }> = {}
    let now = 0
    const packet = () => {
      const ids = pickTranslations(seen, 20)
      for (const id of ids) seen[id] = { seen: (seen[id]?.seen ?? 0) + 1, lastSeen: ++now }
      return ids
    }
    const first = packet()
    const second = packet()
    expect(new Set(first).size).toBe(20)
    const fresh = Math.min(20, translations.length - 20)
    expect(second.slice(0, fresh).some((id) => first.includes(id))).toBe(false)
    expect(second.slice(fresh)).toEqual(first.slice(0, 20 - fresh))
  })
})
