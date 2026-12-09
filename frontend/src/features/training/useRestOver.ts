// While the guided workout says that a rest is over, that keeps up with the clock: how long ago it
// ended, and gone an hour after (resume.ts, `restOverShown`), also on a screen left open. It
// catches up at once when the page comes back to view.
import { useEffect, type Dispatch, type SetStateAction } from 'react'

import { restOverShown, type RestEnd } from './resume'

/** How often "hace 2 min" looks at the clock while it shows: it never lags a minute behind. */
const AGO_EVERY_MS = 5000

export function useRestOver(
  restEnd: RestEnd | null,
  setNow: (now: number) => void,
  setRestEnd: Dispatch<SetStateAction<RestEnd | null>>,
) {
  const saying = restEnd !== null
  useEffect(() => {
    if (!saying) return
    const update = () => {
      const time = Date.now()
      setNow(time)
      setRestEnd((end) => (restOverShown(end, time) ? end : null))
    }
    const interval = window.setInterval(update, AGO_EVERY_MS)
    document.addEventListener('visibilitychange', update)
    window.addEventListener('pageshow', update)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('pageshow', update)
    }
  }, [saying, setNow, setRestEnd])
}
