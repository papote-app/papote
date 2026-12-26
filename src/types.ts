export type Lang = 'fr' | 'de'

export type Localized = Record<Lang, string>

export interface Rule {
  id: string
  label: Localized
  explanation: Localized
  /** neighbouring rules mixed into a drill, because this rule alone nearly always has the same answer */
  contrast?: string[]
}

export interface FilterOption {
  id: string
  label: string
  gapLabel?: string
  gapNote?: string
}

export interface Filter {
  id: string
  label: string
  options: FilterOption[]
}

export interface Topic {
  id: string
  title: string
  description: string
  filters?: Filter[]
  rules: Rule[]
}

export interface Trap {
  answers: string[]
  rule: string
}

export interface Gap {
  answers: string[]
  rule: string
  hint?: string
  tags?: Record<string, string>
  traps?: Trap[]
}

export interface Exercise {
  id: string
  text: string
  gaps: Gap[]
  translation: string
  vocab?: string[]
}

export interface Pack {
  topic: string
  exercises: Exercise[]
}

export interface LoadedExercise extends Exercise {
  topic: string
}

export type GapResult = 'correct' | 'accent' | 'trap' | 'wrong'

export interface GapCheck {
  result: GapResult
  trap?: Trap
}

export interface RuleState {
  box: number
  due: number
  lastCorrectExercise?: string
  correct: number
  wrong: number
  updated?: number
}

export interface ExerciseState {
  seen: number
  lastSeen: number
}

export interface Progress {
  version: 1
  rules: Record<string, RuleState>
  exercises: Record<string, ExerciseState>
  recent: string[]
  /** exercises answered wrong while their rule is not learned yet and badly translated sentences, oldest first */
  retry: string[]
  selectedTopics: string[]
  settings: Settings
  days: Record<string, Record<string, number>>
  resetAt: number
}

export type SyncedProgress = Pick<Progress, 'version' | 'resetAt' | 'rules' | 'exercises' | 'days'>

export interface Settings {
  explanationLang: Lang
  sessionSize: number
  filters: Record<string, Record<string, string[]>>
  seenTopics: string[]
  showAccents: boolean
}
