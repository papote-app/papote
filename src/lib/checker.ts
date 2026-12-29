import type { Gap, GapCheck, GapResult, Rule } from '../types'

export function normalize(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘ʼ`´]/g, "'")
    .replace(/^[\s.,;:!?…«»"“”„]+|[\s.,;:!?…«»"“”„]+$/g, '')
    .replace(/\s+/g, ' ')
    .replace(/'\s+/g, "'")
    .trim()
}

export function stripAccents(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
}

/** Open gaps to check now: the filled ones, or the active one if none is filled (giving up on it). */
export function gapsToCheck(values: string[], checks: (GapCheck | null)[], active: number): number[] {
  const open = checks.flatMap((c, i) => (c ? [] : [i]))
  const filled = open.filter((i) => values[i].trim() !== '')
  return filled.length ? filled : open.filter((i) => i === active)
}

export function checkAnswer(input: string, answers: string[]): GapResult {
  const given = normalize(input)
  if (given === '') return 'wrong'
  const expected = answers.map(normalize)
  if (expected.includes(given)) return 'correct'
  const bare = stripAccents(given)
  if (expected.some((a) => stripAccents(a) === bare)) return 'accent'
  return 'wrong'
}

export function checkGap(input: string, gap: Gap): GapCheck {
  const result = checkAnswer(input, gap.answers)
  if (result !== 'wrong' || normalize(input) === '') return { result }
  const trap = gap.traps?.find((t) => checkAnswer(input, t.answers) !== 'wrong')
  return trap ? { result: 'trap', trap } : { result }
}

export interface CompoundDiagnosis {
  wrong: 'auxiliary' | 'participle' | 'agreement' | 'infinitive'
  /** the part that was right, as typed */
  right: string
  /** the wrong part as typed, empty if it is missing */
  given: string
  futur: boolean
  reflexive: boolean
}

function splitCompound(form: string, futur: boolean): { aux: string; main: string } | null {
  const i = futur ? form.indexOf(' ') : form.lastIndexOf(' ')
  return i === -1 ? null : { aux: form.slice(0, i), main: form.slice(i + 1) }
}

// The final s of mis, pris… belongs to the participle, that of arrivés does not.
const STEM_S = /((^|[^r]|per)mis|pris|quis|assis|clus)$/

function masculineSingular(participle: string): string {
  const p = participle.replace(/([éiuûts])es?$/, '$1')
  return p.endsWith('s') && !STEM_S.test(p) ? p.slice(0, -1) : p
}

function differsInAgreement(given: string, expected: string): boolean {
  const base = masculineSingular(expected)
  return ['', 'e', 's', 'es'].some((ending) => given === base + ending)
}

export function diagnoseCompound(input: string, gap: Gap): CompoundDiagnosis | undefined {
  const futur = gap.tags?.tense === 'futur-proche'
  if (!futur && gap.tags?.tense !== 'passe-compose') return undefined
  if (checkGap(input, gap).result !== 'wrong') return undefined
  const typed = normalize(input)
  const expected = gap.answers.flatMap((a) => splitCompound(normalize(a), futur) ?? [])
  const reflexive = !futur && expected.some(({ aux }) => /[' ]/.test(aux))
  const wrongMain = futur ? 'infinitive' : 'participle'

  if (expected.some(({ aux }) => aux === typed)) return { wrong: wrongMain, right: typed, given: '', futur, reflexive }
  if (expected.some(({ main }) => main === typed)) return { wrong: 'auxiliary', right: typed, given: '', futur, reflexive }

  const parts = splitCompound(typed, futur)
  if (!parts) return undefined
  const { aux, main } = parts
  const sameAux = expected.filter((e) => e.aux === aux)
  if (sameAux.length) {
    const agreement = !futur && sameAux.some((e) => differsInAgreement(main, e.main))
    return { wrong: agreement ? 'agreement' : wrongMain, right: aux, given: main, futur, reflexive }
  }
  if (expected.some((e) => e.main === main)) return { wrong: 'auxiliary', right: main, given: aux, futur, reflexive }
  return undefined
}

export function compoundMessage({ wrong, right, given, futur, reflexive }: CompoundDiagnosis): string {
  if (wrong === 'auxiliary') {
    const start = `${futur ? "L'infinitif" : 'Le participe'} « ${right} » est juste, mais `
    if (!given) return `${start}il manque ${futur ? "la forme d'aller" : reflexive ? "le pronom et l'auxiliaire" : "l'auxiliaire"}.`
    if (futur) return `${start}la forme d'aller est fausse : « ${given} ».`
    return `${start}${reflexive ? "le pronom ou l'auxiliaire" : "l'auxiliaire"} est faux : « ${given} ».`
  }
  const start = futur ? `La forme d'aller « ${right} » est juste` : `L'auxiliaire « ${right} » est juste`
  if (wrong === 'agreement') return `${start}, le verbe aussi. Seul l'accord du participe est faux : « ${given} ».`
  const main = futur ? "l'infinitif" : 'le participe'
  return given ? `${start}, mais ${main} est faux : « ${given} ».` : `${start}, mais il manque ${main}.`
}

export const COMPOUND_RULES: Record<string, Rule> = Object.fromEntries(
  [
    {
      id: 'compound-participle',
      label: { fr: 'Forme du participe passé', de: 'Form des Partizips' },
      explanation: {
        fr: 'Participes réguliers : -er → -é (parler → parlé), -ir → -i (finir → fini), -re → -u (vendre → vendu). Beaucoup de verbes courants ont un participe irrégulier à apprendre : naître → né, venir → venu, prendre → pris.',
        de: 'Regelmäßige Partizipien: -er → -é (parler → parlé), -ir → -i (finir → fini), -re → -u (vendre → vendu). Viele häufige Verben haben ein unregelmäßiges Partizip, das man lernen muss: naître → né, venir → venu, prendre → pris.',
      },
    },
    {
      id: 'compound-agreement',
      label: { fr: 'Accord du participe passé', de: 'Angleichung des Partizips' },
      explanation: {
        fr: "Avec être, le participe s'accorde en général avec le sujet : il est parti, elle est partie, ils sont partis, elles sont parties. Avec avoir, il ne s'accorde pas avec le sujet : elle a mangé, ils ont mangé.",
        de: 'Mit être richtet sich das Partizip in der Regel nach dem Subjekt: il est parti, elle est partie, ils sont partis, elles sont parties. Mit avoir wird es nicht an das Subjekt angeglichen: elle a mangé, ils ont mangé.',
      },
    },
    {
      id: 'compound-infinitive',
      label: { fr: 'Infinitif après aller', de: 'Infinitiv nach aller' },
      explanation: {
        fr: "Après aller, le verbe reste à l'infinitif : il va manger, nous allons prendre. Le pronom réfléchi se place devant l'infinitif et change avec le sujet : je vais me lever, tu vas te lever.",
        de: 'Nach aller steht das Verb im Infinitiv: il va manger, nous allons prendre. Das Reflexivpronomen steht vor dem Infinitiv und richtet sich nach dem Subjekt: je vais me lever, tu vas te lever.',
      },
    },
  ].map((r) => [r.id, r]),
)

function accentOnlyInParticiple(input: string, gap: Gap): boolean {
  if (gap.tags?.tense !== 'passe-compose') return false
  const typed = splitCompound(normalize(input), false)
  return gap.answers.some((a) => {
    const expected = splitCompound(normalize(a), false)
    return !!typed && expected?.aux === typed.aux && stripAccents(expected.main) === stripAccents(typed.main)
  })
}

/** Id of the rule to explain after a mistake: a topic rule or a key of COMPOUND_RULES. SRS booking is separate. */
export function ruleToReview(input: string, gap: Gap, check: GapCheck): string {
  if (check.trap) return check.trap.rule
  const wrong =
    check.result === 'wrong'
      ? diagnoseCompound(input, gap)?.wrong
      : check.result === 'accent' && accentOnlyInParticiple(input, gap)
        ? 'participle'
        : undefined
  // Irregular participles are only tagged as such when the auxiliary is avoir.
  if (gap.rule === 'pc-participe-irr' && wrong) {
    if (wrong === 'auxiliary') return 'pc-avoir'
    if (wrong === 'participle') return gap.rule
  }
  return wrong && wrong !== 'auxiliary' ? `compound-${wrong}` : gap.rule
}
