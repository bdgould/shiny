import { onScopeDispose, ref, watch, type Ref } from 'vue'

/** Formats a running duration: tenths below ten seconds, whole seconds after, then m:ss. */
export function formatElapsed(ms: number): string {
  const seconds = ms / 1000
  if (seconds < 10) return `${seconds.toFixed(1)}s`
  if (seconds < 60) return `${Math.floor(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

/**
 * A live "time since this became active" label, for long-running work such as
 * query execution. Resets each time `active` turns true and stops when it turns false.
 */
export function useElapsedTime(active: Ref<boolean>, intervalMs = 100) {
  const elapsed = ref(formatElapsed(0))
  let timer: ReturnType<typeof setInterval> | null = null

  function stop() {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  watch(
    active,
    (isActive) => {
      stop()
      if (!isActive) return
      const startedAt = Date.now()
      elapsed.value = formatElapsed(0)
      timer = setInterval(() => {
        elapsed.value = formatElapsed(Date.now() - startedAt)
      }, intervalMs)
    },
    { immediate: true }
  )

  onScopeDispose(stop)

  return elapsed
}
