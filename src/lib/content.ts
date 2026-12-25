import type { LoadedExercise, Pack, Topic } from '../types'
import { frenchSpacing } from './typography'

const topicFiles = import.meta.glob<Topic>('../../content/topics/*/topic.json', { eager: true, import: 'default' })
const packFiles = import.meta.glob<Pack>('../../content/topics/*/pack-*.json', { eager: true, import: 'default' })

export const topics: Topic[] = Object.values(topicFiles).sort((a, b) => a.title.localeCompare(b.title))

export const exercisesByTopic: Record<string, LoadedExercise[]> = {}
for (const pack of Object.values(packFiles)) {
  const list = (exercisesByTopic[pack.topic] ??= [])
  for (const ex of pack.exercises) list.push({ ...ex, topic: pack.topic })
}

export function findRule(topicId: string, ruleId: string) {
  return topics.find((t) => t.id === topicId)?.rules.find((r) => r.id === ruleId)
}

function gapOptions(ex: LoadedExercise, gapIndex: number) {
  const tags = ex.gaps[gapIndex]?.tags ?? {}
  const filters = topics.find((t) => t.id === ex.topic)?.filters ?? []
  return filters.flatMap((f) => f.options.filter((o) => tags[f.id] === o.id))
}

export function hasTenseChoice(ex: LoadedExercise, gapIndex: number): boolean {
  return gapOptions(ex, gapIndex).some((o) => o.gapNote)
}

export function gapHint(ex: LoadedExercise, gapIndex: number, revealed = false): string {
  const labels = gapOptions(ex, gapIndex).flatMap((o) => {
    const label = revealed && o.gapNote ? o.label.toLowerCase() : o.gapLabel
    return label ? [label] : []
  })
  return [ex.gaps[gapIndex]?.hint, ...labels].filter(Boolean).join(' · ')
}

export function exerciseNotes(ex: LoadedExercise): string[] {
  const notes = ex.gaps.flatMap((_, i) => gapOptions(ex, i).flatMap((o) => (o.gapNote ? [frenchSpacing(o.gapNote)] : [])))
  return [...new Set(notes)]
}

export type Segment = { kind: 'text'; value: string } | { kind: 'gap'; index: number }

export function parseText(text: string): Segment[] {
  const out: Segment[] = []
  const re = /\{(\d+)\}/g
  let last = 0
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ kind: 'text', value: frenchSpacing(text.slice(last, m.index)) })
    out.push({ kind: 'gap', index: Number(m[1]) })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ kind: 'text', value: frenchSpacing(text.slice(last)) })
  return out
}

export function findExercise(id: string): LoadedExercise | undefined {
  return Object.values(exercisesByTopic).flat().find((e) => e.id === id)
}
