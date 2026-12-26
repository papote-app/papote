import { normalize, stripAccents } from './checker'
import { exercisesByTopic } from './content'
import { frenchSpacing } from './typography'
import { allForms, conjugate, knownVerbs, rulesFor, startsWithVowel, type Agreement, type Tense, type VerbForm } from './verbs'

export interface VerbSpec {
  lemma: string
  tense: Tense
  person: number
  agree?: Agreement[]
  /** words between auxiliary and main verb, e.g. "déjà" or "-tu déjà" */
  insert?: string
}

export interface Translation {
  id: string
  source: string
  /** `[a|b]` = alternatives, `{0}` = verb, `/n` = noun, `/a` = adjective or adverb, everything else is a small word */
  solutions: string[]
  verbs: VerbSpec[][]
  rules?: Record<string, string>
}

type Kind = 'word' | 'content' | 'noun' | 'verb'

interface Unit {
  kind: Kind
  text: string
  max: number
  verb?: VerbSpec
  comma?: boolean
}

export interface UnitResult {
  text: string
  given: string
  earned: number
  max: number
  note: string
}

export interface Evaluation {
  percent: number
  /** the accepted sentence cut into the same parts as `units`, with capital, commas and spaces */
  shown: string[]
  units: UnitResult[]
  extras: string[]
  solution: string
  /** rule keys practised by the parts that are fully correct */
  rules: string[]
}

const packs = import.meta.glob<{ exercises: Translation[] }>('../../content/translations/pack-*.json', {
  eager: true,
  import: 'default',
})
export const translations: Translation[] = Object.values(packs).flatMap((p) => p.exercises)

const POINTS: Record<Kind, number> = { word: 1, content: 2, noun: 2, verb: 4 }
const EXTRA_COST = 1
const ELIDING = ['je', 'ne', 'que', 'me', 'te', 'se', 'de']
const DIGITS: Record<string, string> = { 2: 'deux', 3: 'trois', 7: 'sept', 10: 'dix' }
const DETERMINERS = [
  ['le', 'la', "l'", 'les'], ['un', 'une', 'des'], ['mon', 'ma', 'mes'], ['ton', 'ta', 'tes'], ['son', 'sa', 'ses'],
  ['ce', 'cet', 'cette', 'ces'], ['leur', 'leurs'], ['tout', 'toute', 'tous', 'toutes'],
  ['lequel', 'laquelle', 'lesquels', 'lesquelles'],
]
const IRREGULAR_ADJECTIVES = [
  ['beau', 'bel', 'belle', 'beaux', 'belles'], ['nouveau', 'nouvel', 'nouvelle', 'nouveaux', 'nouvelles'],
  ['vieux', 'vieil', 'vieille', 'vieilles'],
]

export function tokenize(s: string): string[] {
  return s
    .replace(/[’‘ʼ`´]/g, "'")
    .replace(/[.,;:!?«»"“”„…()]/g, ' ')
    .replace(/(^|\s)(aujourd|quelqu)'/gi, '$1$2\u0001')
    .replace(/'/g, "' ")
    .replace(/(\d)\s*h(?=\s|$)/gi, '$1 heures')
    .replace(/(\S)(-(?:t-)?(?:je|tu|il|elle|on|nous|vous|ils|elles))(?=\s|$)/gi, '$1 $2')
    .replace(/\u0001/g, "'")
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => DIGITS[t] ?? t)
}

const tokensOf = (s: string) => tokenize(normalize(s))
const key = (s: string) => tokensOf(s).join(' ')

export function joinTokens(tokens: string[]): string {
  return tokens.reduce((out, t) => (out === '' || out.endsWith("'") || t.startsWith('-') ? out + t : `${out} ${t}`), '')
}

function agreements({ tense, agree }: VerbSpec): Agreement[] {
  if (tense !== 'passe-compose') return ['m']
  return agree ?? ['m']
}

function withInsert(form: string, spec: VerbSpec): string {
  if (!spec.insert) return form
  const at = spec.tense === 'futur-proche' ? form.indexOf(' ') : form.lastIndexOf(' ')
  const gap = spec.insert.startsWith('-') ? '' : ' '
  return `${form.slice(0, at)}${gap}${spec.insert}${form.slice(at)}`
}

const formCache = new Map<string, (VerbForm & { key: string })[]>()

function formsOf(lemma: string) {
  let forms = formCache.get(lemma)
  if (!forms) {
    forms = allForms(lemma).map((f) => ({ ...f, key: key(f.form) }))
    formCache.set(lemma, forms)
  }
  return forms
}

const correctForms = (v: VerbSpec) => agreements(v).map((a) => conjugate(v.lemma, v.tense, v.person, a))

function product<T>(lists: T[][]): T[][] {
  return lists.reduce<T[][]>((acc, list) => acc.flatMap((a) => list.map((x) => [...a, x])), [[]])
}

export function expandPattern(pattern: string, verbs: VerbSpec[][]): Unit[][] {
  const pieces = pattern.split(/(\[[^\]]*\])/).map((p) => (p.startsWith('[') ? p.slice(1, -1).split('|') : [p]))
  return product(pieces).flatMap((chosen) => {
    const words = chosen.join('').trim().split(/\s+/)
    const used = [...new Set(words.flatMap((w) => /\{(\d+)\}/.exec(w)?.[1] ?? []))]
    return product(used.map((i) => verbs[Number(i)].map((spec) => ({ i, spec })))).map((choice) => {
      const units = words.flatMap((raw): Unit[] => {
        const word = raw.replace(/,$/, '')
        const comma = raw !== word
        const verb = /^(.*?)\{(\d+)\}$/.exec(word)
        if (verb) {
          const spec = choice.find((c) => c.i === verb[2])!.spec
          const inserted = spec.insert ? tokenize(spec.insert).length : 0
          const unit: Unit = {
            kind: 'verb', text: withInsert(correctForms(spec)[0], spec), max: POINTS.verb + inserted, verb: spec, comma,
          }
          return [...tokenize(verb[1]).map((text): Unit => ({ kind: 'word', text, max: POINTS.word })), unit]
        }
        const [text, tag] = word.split('/')
        const kind: Kind = tag === 'n' ? 'noun' : tag === 'a' ? 'content' : 'word'
        const parts = tokenize(text)
        return parts.map((t, i) => {
          const last = i === parts.length - 1
          const k = last ? kind : 'word'
          return { kind: k, text: t, max: POINTS[k], comma: comma && last }
        })
      })
      return units.map((u, i) =>
        u.kind === 'word' && ELIDING.includes(u.text.toLowerCase()) && units[i + 1] && startsWithVowel(units[i + 1].text)
          ? { ...u, text: `${u.text.slice(0, -1)}'` }
          : u,
      )
    })
  })
}

const expansions = new Map<string, Unit[][]>()

export function expand(ex: Translation): Unit[][] {
  let list = expansions.get(ex.id)
  if (!list) {
    list = ex.solutions.flatMap((s) => expandPattern(s, ex.verbs))
    expansions.set(ex.id, list)
  }
  return list
}

let words: Set<string> | undefined

/** Every French word form the app knows: a slip that hits one of them is a wrong word, not a typo. */
function lexicon(): Set<string> {
  if (!words) {
    words = new Set()
    const add = (s: string) => tokensOf(s).forEach((t) => words!.add(t))
    for (const e of Object.values(exercisesByTopic).flat()) {
      add(e.text.replace(/\{\d+\}/g, ' '))
      e.gaps.forEach((g) => g.answers.forEach(add))
    }
    for (const v of knownVerbs) allForms(v).forEach((f) => add(f.form))
    for (const t of translations) for (const units of expand(t)) units.forEach((u) => add(u.text))
  }
  return words
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}

function isTypo(given: string, expected: string): boolean {
  if (lexicon().has(given)) return false
  if (stripAccents(given) === stripAccents(expected)) return true
  const limit = expected.length >= 8 ? 2 : 1
  const slips = Math.min(distance(given, expected), distance(stripAccents(given), stripAccents(expected)))
  return expected.length >= 4 && slips <= limit
}

const adjectiveStem = (s: string) =>
  IRREGULAR_ADJECTIVES.find((g) => g.includes(s))?.[0] ?? s.replace(/[esx]+$/, '').replace(/(.)\1$/, '$1')

const differsInElision = (a: string, b: string) =>
  a.endsWith("'") !== b.endsWith("'") && a.replace(/(['eai])$/, '') === b.replace(/(['eai])$/, '')

interface Grade {
  earned: number
  note: string
}

const UNKNOWN: Grade = { earned: 0, note: 'non reconnu' }
const MISSING: Grade = { earned: 0, note: 'manque' }

function gradeWord(given: string, unit: Unit): Grade {
  const expected = normalize(unit.text)
  if (given === expected) return { earned: unit.max, note: '' }
  const half = (note: string) => ({ earned: unit.max / 2, note })
  if (differsInElision(given, expected)) return half('élision')
  if (unit.kind !== 'word' && adjectiveStem(given).length > 1 && adjectiveStem(given) === adjectiveStem(expected)) {
    return half('mauvais accord')
  }
  if (isTypo(given, expected)) return half('orthographe')
  if (DETERMINERS.some((g) => g.includes(given) && g.includes(expected))) return { earned: 0, note: 'genre ou nombre faux' }
  return unit.kind === 'word' ? { earned: 0, note: 'autre mot attendu' } : UNKNOWN
}

function gradeForm(given: string[], spec: VerbSpec): Grade {
  if (given.length === 0) return MISSING
  const typed = given.join(' ')
  const correct = correctForms(spec).map(tokensOf)
  if (correct.some((c) => c.join(' ') === typed)) return { earned: 4, note: '' }

  const matches = formsOf(spec.lemma).filter((f) => f.key === typed)
  if (matches.some((f) => f.tense === spec.tense && f.person === spec.person)) {
    return { earned: 3, note: "seul l'accord du participe est faux" }
  }
  if (matches.some((f) => f.person === spec.person && f.tense !== 'infinitif')) return { earned: 3, note: 'bon verbe, mauvais temps' }
  if (matches.some((f) => f.tense === spec.tense)) return { earned: 2, note: 'bon temps, mauvaise personne' }
  if (matches.some((f) => f.tense === 'infinitif')) return { earned: 1, note: 'bon verbe, mais pas conjugué' }
  if (matches.length) return { earned: 1, note: 'bon verbe, mais temps et personne faux' }

  if (/^(se |s')/.test(spec.lemma)) {
    const main = correct.map((c) => c.at(-1))
    const bare = given.length < correct[0].length && main.some((m) => adjectiveStem(m!) === adjectiveStem(given.at(-1)!))
    if (bare) return { earned: 2, note: 'il manque le pronom réfléchi' }
  }

  const typo = correct.some(
    (c) => c.length === given.length && c.every((t, i) => t === given[i] || isTypo(given[i], t)),
  )
  if (typo) return { earned: 2, note: 'orthographe' }

  const futur = spec.tense === 'futur-proche'
  if (futur || spec.tense === 'passe-compose') {
    const split = (t: string[]) => {
      const at = futur ? 1 : t.length - 1
      return [t.slice(0, at).join(' '), t.slice(at).join(' ')]
    }
    const main = futur ? "l'infinitif" : 'le participe'
    const aux = futur ? "la forme d'aller" : "l'auxiliaire"
    const parts = correct.map(split)
    if (parts.some(([a]) => a === typed)) return { earned: 1, note: `il manque ${main}` }
    if (parts.some(([, m]) => m === typed)) return { earned: 1, note: `il manque ${aux}` }
    const [givenAux, givenMain] = split(given)
    if (parts.some(([a, m]) => a === givenAux && m.slice(0, 2) === givenMain.slice(0, 2))) {
      return { earned: 2, note: `${aux} est juste, ${main} est faux` }
    }
    const helper = givenAux.split(' ').at(-1) ?? ''
    const helpers = ['avoir', 'être', 'aller'].flatMap(formsOf).filter((f) => f.key === helper)
    const sameMain = parts.some(([, m]) => m === givenMain || (!futur && adjectiveStem(m) === adjectiveStem(givenMain)))
    if (given.length === correct[0].length && helpers.length && sameMain) {
      const samePerson = helpers.some((f) => f.person === spec.person)
      return { earned: samePerson ? 2 : 1, note: `bon verbe, mais ${aux} est faux` }
    }
  } else if (given.length === correct[0].length && !lexicon().has(given.at(-1)!)) {
    const [g, e] = [given.at(-1)!, correct[0].at(-1)!]
    if (e.length > 3 && g.slice(0, 3) === e.slice(0, 3)) return { earned: 1, note: 'bon verbe, forme fausse' }
  }
  return UNKNOWN
}

function gradeVerb(given: string[], unit: Unit): Grade {
  const spec = unit.verb!
  const insert = spec.insert ? tokensOf(spec.insert) : []
  if (insert.length === 0) return gradeForm(given, spec)
  const expectedAt = tokensOf(unit.text).findIndex((t) => t === insert[0])
  let points = 0
  let misplaced = false
  const rest = [...given]
  for (const [i, word] of insert.entries()) {
    const at = given.indexOf(word)
    if (at === -1) continue
    rest.splice(rest.indexOf(word), 1)
    const right = at === expectedAt + i || at === given.length - rest.length - 1 + expectedAt
    misplaced ||= !right
    points += right ? 1 : 0.5
  }
  const g = gradeForm(rest, spec)
  if (given.length === 0) return g
  const lost = misplaced ? `« ${spec.insert} » est mal placé` : points < insert.length ? `il manque « ${spec.insert} »` : ''
  return { earned: g.earned + points, note: [g.note, lost].filter(Boolean).join(', ') }
}

const HALF_PLACE = 'mauvaise place'

function align(units: Unit[], tokens: string[], grades: Map<string, Grade>): { units: UnitResult[]; extras: string[]; earned: number; max: number } {
  const n = units.length
  const m = tokens.length
  const best = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(-Infinity))
  const taken = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(-1))
  const grade = (i: number, from: number, to: number): Grade => {
    const id = `${units[i].kind}:${units[i].text}:${from}:${to}`
    let g = grades.get(id)
    if (!g) {
      const given = tokens.slice(from, to)
      g = units[i].kind === 'verb' ? gradeVerb(given, units[i]) : given.length ? gradeWord(given[0], units[i]) : MISSING
      grades.set(id, g)
    }
    return g
  }
  const reach = units.map((u) => (u.kind === 'verb' ? tokensOf(u.text).length + 1 : 1))
  best[0][0] = 0
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (j > 0 && best[i][j - 1] - EXTRA_COST > best[i][j]) {
        best[i][j] = best[i][j - 1] - EXTRA_COST
        taken[i][j] = -1
      }
      if (i === 0) continue
      for (let k = 0; k <= Math.min(j, reach[i - 1]); k++) {
        const score = best[i - 1][j - k] + grade(i - 1, j - k, j).earned
        // On a tie the longer match explains more than an extra word would.
        if (score > best[i][j] || (k > 0 && score === best[i][j])) {
          best[i][j] = score
          taken[i][j] = k
        }
      }
    }
  }

  const results: UnitResult[] = []
  const extras: string[] = []
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const k = taken[i][j]
    if (k === -1) extras.unshift(tokens[--j])
    else {
      const unit = units[i - 1]
      results.unshift({ text: unit.text, given: joinTokens(tokens.slice(j - k, j)), max: unit.max, ...grade(i - 1, j - k, j) })
      j -= k
      i--
    }
  }

  results.forEach((r, i) => {
    if (r.earned > 0 || units[i].kind === 'verb') return
    const wanted = normalize(r.text)
    const at = extras.indexOf(wanted)
    const other = results.find((o, l) => o.earned === 0 && l !== i && o.given === wanted && units[l].kind !== 'verb')
    if (at === -1 && !other) return
    if (at !== -1) extras.splice(at, 1)
    if (r.given) extras.push(...(other || at === -1 ? [] : [r.given]))
    Object.assign(r, { given: wanted, earned: r.max / 2, note: HALF_PLACE })
  })
  return {
    units: results,
    extras,
    earned: results.reduce((a, r) => a + r.earned, 0) - extras.length * EXTRA_COST,
    max: units.reduce((a, u) => a + u.max, 0),
  }
}

function displayParts(units: Unit[], source: string): string[] {
  const end = /[.!?]$/.exec(source)?.[0] ?? ''
  return units.map((u, i) => {
    const next = units[i + 1]?.text
    const text = i === 0 ? u.text.charAt(0).toUpperCase() + u.text.slice(1) : u.text
    if (next === undefined) return frenchSpacing(text + (end === '.' ? '.' : end && ` ${end}`))
    return `${text}${u.comma ? ',' : ''}${u.text.endsWith("'") || next.startsWith('-') ? '' : ' '}`
  })
}

export function display(units: Unit[], source: string): string {
  return displayParts(units, source).join('')
}

export function evaluate(input: string, ex: Translation): Evaluation {
  const tokens = tokensOf(input)
  let best: { percent: number; units: Unit[]; result: ReturnType<typeof align> } | undefined
  const grades = new Map<string, Grade>()
  for (const units of expand(ex)) {
    const result = align(units, tokens, grades)
    const perfect = result.extras.length === 0 && result.units.every((u) => u.earned === u.max)
    const percent = perfect ? 100 : Math.min(99, Math.max(0, Math.round((100 * result.earned) / result.max)))
    if (!best || percent > best.percent) best = { percent, units, result }
    if (perfect) break
  }
  const { percent, result } = best!
  const units = best!.units.map((u, i) => {
    const r = result.units[i]
    return u.kind === 'verb' && r.earned === r.max ? { ...u, text: r.given } : u
  })
  const rules = result.units.flatMap((r, i) => {
    if (r.earned !== r.max) return []
    const { verb } = units[i]
    if (verb) return rulesFor(verb.lemma, verb.tense).map((rule) => `conjugation:${rule}`)
    const word = normalize(units[i].text)
    const next = units[i + 1] && result.units[i + 1].earned > 0 ? `${word} ${normalize(units[i + 1].text)}` : ''
    return ex.rules?.[next] ?? ex.rules?.[word] ?? []
  })
  return { percent, units: result.units, extras: result.extras, shown: displayParts(units, ex.source), solution: display(units, ex.source), rules: [...new Set(rules)] }
}

export function otherSolutions(ex: Translation, shown: string, limit = 3): string[] {
  const firsts = ex.solutions.map((s) => display(expandPattern(s, ex.verbs)[0], ex.source))
  const all = [...firsts, ...expand(ex).map((u) => display(u, ex.source))]
  return [...new Set(all)].filter((s) => s !== shown).slice(0, limit)
}

export const findTranslation = (id: string) => translations.find((t) => t.id === id)

export function pickTranslations(
  seen: Record<string, { seen: number; lastSeen: number }>,
  count: number,
  random: () => number = Math.random,
): string[] {
  return translations
    .map((t) => ({ id: t.id, seen: seen[t.id]?.seen ?? 0, last: seen[t.id]?.lastSeen ?? 0, r: random() }))
    .sort((a, b) => a.seen - b.seen || (a.seen ? a.last - b.last : 0) || a.r - b.r)
    .slice(0, count)
    .map((t) => t.id)
}
