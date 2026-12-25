import { computed, ref, watch } from 'vue'
import { progress } from './store'
import { computeStreak, dailyTotals, dayKey } from './streak'

const today = ref(dayKey(new Date()))

function refresh(): void {
  today.value = dayKey(new Date())
}

watch(() => progress.days, refresh, { deep: true, flush: 'sync' })

export const streak = computed(() => computeStreak(dailyTotals(progress.days), today.value))

/** Keeps `streak` right across midnight while the app stays open. Returns a stop function. */
export function startDayClock(): () => void {
  refresh()
  const timer = setInterval(refresh, 60_000)
  document.addEventListener('visibilitychange', refresh)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', refresh)
  }
}
