import { useEffect } from 'react'

/**
 * Keeps the screen on while the component is mounted. Browsers drop the lock when the page is
 * hidden, so it is asked for again when the page comes back. Where the browser has no such
 * thing, or refuses, nothing happens: the screen just dims as usual.
 */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let closed = false

    async function acquire() {
      try {
        const next = await navigator.wakeLock?.request('screen')
        if (!next) return
        if (closed) void next.release().catch(() => undefined)
        else lock = next
      } catch {
        // Refused (low battery, no permission): the screen works the same.
      }
    }
    function onVisible() {
      if (document.visibilityState === 'visible') void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      closed = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release().catch(() => undefined)
      lock = null
    }
  }, [])
}
