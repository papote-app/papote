import { reactive, ref, watch } from 'vue'
import type { SyncedProgress } from '../types'
import { applySynced, clearSynced, revision, syncedPart } from './store'
import { loadUserName, saveUserName } from './storage'

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'offline' | 'error'

export const user = reactive({ name: loadUserName() })
export const syncState = reactive({ status: 'idle' as SyncStatus, message: '', lastSync: 0 })
export const access = reactive({ needed: false })
const syncedRevision = ref(-1)

export const hasPendingChanges = () => revision.value !== syncedRevision.value

const DEBOUNCE_MS = 2000
let timer: ReturnType<typeof setTimeout> | undefined
let inflight = false
let again = false

export type CodeResult = 'ok' | 'wrong' | 'limited' | 'offline' | 'error'

export async function submitCode(code: string): Promise<CodeResult> {
  try {
    const res = await fetch('/api/access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    })
    if (res.ok) {
      access.needed = false
      return 'ok'
    }
    if (res.status === 401) return 'wrong'
    if (res.status === 429) return 'limited'
    return 'error'
  } catch {
    return 'offline'
  }
}

async function checkAccess(): Promise<void> {
  try {
    const res = await fetch('/api/access')
    if (!res.ok) return
    const data = (await res.json()) as { required: boolean; granted: boolean }
    access.needed = data.required && !data.granted
  } catch {
    // offline: the next sync will tell
  }
}

function errorMessage(status: number): string {
  if (status === 401) return "Code d'accès requis."
  if (status === 403) return "Ce serveur n'accepte plus de nouveaux utilisateurs."
  if (status === 400) return 'Le serveur a refusé les données.'
  return 'Erreur du serveur.'
}

export async function syncNow(): Promise<void> {
  clearTimeout(timer)
  if (!user.name || access.needed) return
  if (inflight) {
    again = true
    return
  }
  inflight = true
  syncState.status = 'syncing'
  const sent = revision.value
  try {
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: user.name, progress: syncedPart() }),
    })
    if (!res.ok) {
      if (res.status === 401) access.needed = true
      syncState.status = 'error'
      syncState.message = errorMessage(res.status)
      return
    }
    const data = (await res.json()) as { name: string; progress: SyncedProgress }
    if (revision.value === sent) {
      applySynced(data.progress)
      syncedRevision.value = sent
    } else {
      again = true
    }
    if (user.name && data.name.toLowerCase() === user.name.toLowerCase()) {
      user.name = data.name
      saveUserName(data.name)
    }
    syncState.status = 'ok'
    syncState.message = ''
    syncState.lastSync = Date.now()
  } catch {
    syncState.status = 'offline'
  } finally {
    inflight = false
    if (again) {
      again = false
      void syncNow()
    }
  }
}

export function scheduleSync(): void {
  clearTimeout(timer)
  timer = setTimeout(() => void syncNow(), DEBOUNCE_MS)
}

export function login(name: string): void {
  user.name = name.trim().replace(/\s+/g, ' ')
  saveUserName(user.name)
  syncedRevision.value = -1
  void syncNow()
}

export function logout(): void {
  clearTimeout(timer)
  user.name = null
  saveUserName(null)
  clearSynced()
  syncedRevision.value = revision.value
  syncState.status = 'idle'
  syncState.message = ''
}

export function startSync(): void {
  watch(revision, scheduleSync)
  window.addEventListener('online', () => void syncNow())
  document.addEventListener('visibilitychange', () => void syncNow())
  void checkAccess().then(syncNow)
}
