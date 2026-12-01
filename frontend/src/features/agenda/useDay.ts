import { useSearchParams } from 'react-router'

import { parseDay, today } from '../../lib/dates'

export type AgendaDay = {
  /** The day the agenda looks at: the week and the month on screen are the ones it is in. */
  day: string
  /** Whether a day was chosen (a tap on the month, a jump), as opposed to today by default. */
  chosen: boolean
  setDay: (day: string) => void
  /** Open the week of `day` with that day marked: where a tap on the month and a jump lead. */
  goToDay: (day: string) => void
}

/**
 * The day of the agenda, kept in the URL (`?dia=YYYY-MM-DD`) so that the week and the month
 * share it and it survives a reload. Today leaves the URL clean.
 */
export function useDay(): AgendaDay {
  const [params, setParams] = useSearchParams()
  const date = today()
  const chosen = parseDay(params.get('dia'))
  const update = (next: string, toWeek: boolean) => {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next === date) updated.delete('dia')
        else updated.set('dia', next)
        // The week is the agenda's first view: no `v` in the URL (`useView`).
        if (toWeek) updated.delete('v')
        return updated
      },
      { replace: true },
    )
  }
  return {
    day: chosen ?? date,
    chosen: chosen !== null && chosen !== date,
    setDay: (next) => update(next, false),
    goToDay: (next) => update(next, true),
  }
}
