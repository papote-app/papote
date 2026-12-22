import type { Progress } from '../types'

const KEY = 'papote:v1'

export function emptyProgress(): Progress {
  return { version: 1, rules: {}, exercises: {}, recent: [], selectedTopics: [], settings: { explanationLang: 'fr', sessionSize: 20, filters: {}, seenTopics: [] }, days: {} }
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyProgress()
    return parseProgress(raw)
  } catch {
    return emptyProgress()
  }
}

export function parseProgress(raw: string): Progress {
  const data = JSON.parse(raw)
  if (data?.version !== 1 || typeof data.rules !== 'object' || typeof data.exercises !== 'object') {
    throw new Error('format inconnu')
  }
  const base = emptyProgress()
  return { ...base, ...data, settings: { ...base.settings, ...data.settings } }
}

export function saveProgress(p: Progress): void {
  localStorage.setItem(KEY, JSON.stringify(p))
}

export async function requestPersistence(): Promise<void> {
  if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
    await navigator.storage.persist()
  }
}
