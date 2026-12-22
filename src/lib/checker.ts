import type { Gap, GapCheck, GapResult } from '../types'

export function normalize(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘ʼ`´]/g, "'")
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
