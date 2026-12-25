import verbData from '../../content/translations/verbs.json'

export type Tense =
  | 'present'
  | 'passe-compose'
  | 'imparfait'
  | 'futur-proche'
  | 'futur-simple'
  | 'conditionnel-present'
  | 'infinitif'
export type Agreement = 'm' | 'f' | 'mp' | 'fp'

export interface VerbForm {
  form: string
  tense: Tense
  person: number
  agree: Agreement
}

interface VerbData {
  present?: string[]
  imparfait?: string
  futur?: string
  participle?: string
  aux?: string
}

const DATA: Record<string, VerbData> = verbData
const TENSES: Tense[] = [
  'present', 'passe-compose', 'imparfait', 'futur-proche', 'futur-simple', 'conditionnel-present', 'infinitif',
]
const AGREEMENTS: Agreement[] = ['m', 'f', 'mp', 'fp']
const PRONOUNS = ['me', 'te', 'se', 'nous', 'vous', 'se']
const IMPARFAIT = ['ais', 'ais', 'ait', 'ions', 'iez', 'aient']
const FUTUR = ['ai', 'as', 'a', 'ons', 'ez', 'ont']
const BASE = ['être', 'avoir', 'aller', 'faire']

export const startsWithVowel = (s: string) => /^[aeiouyhâàéèêëîïôûœ]/i.test(s)

const isReflexive = (lemma: string) => /^(se |s')/.test(lemma)
const baseOf = (lemma: string) => lemma.replace(/^(se |s')/, '')

export function isKnownVerb(lemma: string): boolean {
  return baseOf(lemma) in DATA
}

interface Paradigm {
  present: string[]
  imparfait: string
  futur: string
  participle: string
  aux: string
}

function regularPresent(base: string): string[] {
  const stem = base.slice(0, -2)
  const endings = base.endsWith('er') ? ['e', 'es', 'e', 'ons', 'ez', 'ent'] : ['s', 's', '', 'ons', 'ez', 'ent']
  return endings.map((e) => (e === 'ons' && stem.endsWith('g') ? `${stem}eons` : stem + e))
}

function paradigm(base: string): Paradigm {
  const d = DATA[base]
  if (!d) throw new Error(`unknown verb: ${base}`)
  const present = d.present ?? regularPresent(base)
  return {
    present,
    imparfait: d.imparfait ?? present[3].replace(/ons$/, ''),
    futur: d.futur ?? base.replace(/e$/, ''),
    participle: d.participle ?? base.slice(0, -2) + (base.endsWith('er') ? 'é' : 'u'),
    aux: d.aux ?? 'avoir',
  }
}

function agreeing(participle: string, agree: Agreement): string {
  if (agree === 'm') return participle
  if (agree === 'mp') return participle.endsWith('s') ? participle : `${participle.replace('û', 'u')}s`
  return participle.replace('û', 'u') + (agree === 'f' ? 'e' : 'es')
}

function withPronoun(lemma: string, person: number, form: string): string {
  if (!isReflexive(lemma)) return form
  const pronoun = PRONOUNS[person - 1]
  return pronoun.endsWith('e') && startsWithVowel(form) ? `${pronoun.slice(0, -1)}'${form}` : `${pronoun} ${form}`
}

export function conjugate(lemma: string, tense: Tense, person: number, agree: Agreement = 'm'): string {
  const base = baseOf(lemma)
  const p = paradigm(base)
  const i = person - 1
  const finite = (form: string) => (p.present[i] ? withPronoun(lemma, person, form) : '')
  switch (tense) {
    case 'present':
      return finite(p.present[i])
    case 'imparfait':
      return finite((IMPARFAIT[i].startsWith('i') ? p.imparfait.replace(/ge$/, 'g') : p.imparfait) + IMPARFAIT[i])
    case 'futur-simple':
      return finite(p.futur + FUTUR[i])
    case 'conditionnel-present':
      return finite(p.futur + IMPARFAIT[i])
    case 'passe-compose': {
      const aux = paradigm(isReflexive(lemma) ? 'être' : p.aux).present[i]
      return finite(`${aux} ${agreeing(p.participle, agree)}`)
    }
    case 'futur-proche':
      return p.present[i] ? `${paradigm('aller').present[i]} ${withPronoun(lemma, person, base)}` : ''
    case 'infinitif':
      return withPronoun(lemma, person, base)
  }
}

const cache = new Map<string, VerbForm[]>()

export function allForms(lemma: string): VerbForm[] {
  let forms = cache.get(lemma)
  if (!forms) {
    forms = TENSES.flatMap((tense) =>
      [1, 2, 3, 4, 5, 6].flatMap((person) =>
        (tense === 'passe-compose' ? AGREEMENTS : (['m'] as Agreement[])).map((agree) => ({
          form: conjugate(lemma, tense, person, agree), tense, person, agree,
        })),
      ),
    ).filter((f) => f.form)
    cache.set(lemma, forms)
  }
  return forms
}

export const knownVerbs = Object.keys(DATA)

/** Grammar rules (conjugation topic) that a correct form of this verb practises. */
export function rulesFor(lemma: string, tense: Tense): string[] {
  const base = baseOf(lemma)
  const p = paradigm(base)
  const er = base.endsWith('er') && base !== 'aller'
  const regularFutur = p.futur === base.replace(/e$/, '')
  switch (tense) {
    case 'present':
      if (BASE.includes(base)) return ['present-base']
      if (er) return [p.present.join() === regularPresent(base).join() && !base.endsWith('ger') ? 'present-er' : 'present-er-orth']
      return [p.present[3].endsWith('issons') ? 'present-ir' : 'present-irr']
    case 'passe-compose': {
      const regular = p.participle === base.slice(0, -2) + (base.endsWith('er') ? 'é' : base.endsWith('ir') ? 'i' : 'u')
      const rule = isReflexive(lemma) ? 'pc-pronominal' : p.aux === 'être' ? 'pc-etre' : regular ? 'pc-avoir' : 'pc-participe-irr'
      return [rule, 'choix-pc-imparfait']
    }
    case 'imparfait':
      return ['imparfait', 'choix-pc-imparfait']
    case 'futur-proche':
      return ['futur-proche']
    case 'futur-simple':
      return [regularFutur ? 'futur-simple-reg' : er ? 'futur-simple-orth' : 'futur-simple-irr']
    case 'conditionnel-present':
      return [regularFutur ? 'conditionnel-reg' : er ? 'conditionnel-orth' : 'conditionnel-irr']
    case 'infinitif':
      return []
  }
}
