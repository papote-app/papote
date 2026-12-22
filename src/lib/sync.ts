import { reactive, ref, watch } from 'vue'
import type { SyncedProgress } from '../types'
import { applySynced, clearSynced, revision, syncedPart } from './store'
import { loadUserName, saveUserName } from './storage'

export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'offline' | 'error'

export const user = reactive({ name: loadUserName() })
export const syncState = reactive({ status: 'idle' as SyncStatus, message: '', lastSync: 0 })
const syncedRevision = ref(-1)

export const hasPendingChanges = () => revision.value !== syncedRevision.value

const DEBOUNCE_MS = 2000
let timer: ReturnType<typeof setTimeout> | undefined
let inflight = false
let again = false

function errorMessage(status: number): string {
  if (status === 403) return "Ce serveur n'accepte plus de nouveaux utilisateurs."
  if (status === 400) return 'Le serveur a refusé les données.'
  return 'Erreur du serveur.'
}

export async function syncNow(): Promise<void> {
  clearTimeout(timer)
  if (!user.name) return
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
  void syncNow()
}
