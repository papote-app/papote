import type { Progress } from '../types'

const KEY = 'papote:v1'
const DEVICE_KEY = 'papote:device'
const USER_KEY = 'papote:user'

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

let deviceId: string | undefined

export function getDeviceId(): string {
  if (deviceId) return deviceId
  try {
    deviceId = localStorage.getItem(DEVICE_KEY) ?? undefined
    if (!deviceId) {
      deviceId = randomId()
      localStorage.setItem(DEVICE_KEY, deviceId)
    }
  } catch {
    deviceId = randomId()
  }
  return deviceId
}

export function loadUserName(): string | null {
  try {
    return localStorage.getItem(USER_KEY)
  } catch {
    return null
  }
}

export function saveUserName(name: string | null): void {
  if (name === null) localStorage.removeItem(USER_KEY)
  else localStorage.setItem(USER_KEY, name)
}

export function emptyProgress(): Progress {
  return {
    version: 1,
    rules: {},
    exercises: {},
    recent: [],
    selectedTopics: [],
    settings: { explanationLang: 'fr', sessionSize: 20, translationSize: 10, filters: {}, seenTopics: [], showAccents: false },
    days: {},
    resetAt: 0,
  }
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
  const days: Progress['days'] = {}
  for (const [day, value] of Object.entries(data.days ?? {})) {
    days[day] = typeof value === 'number' ? { [getDeviceId()]: value } : (value as Record<string, number>)
  }
  return { ...base, ...data, days, settings: { ...base.settings, ...data.settings } }
}

export function saveProgress(p: Progress): void {
  localStorage.setItem(KEY, JSON.stringify(p))
}

export async function requestPersistence(): Promise<void> {
  if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
    await navigator.storage.persist()
  }
}
