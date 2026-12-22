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
