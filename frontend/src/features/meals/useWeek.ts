import { useSearchParams } from 'react-router'

import { mondayOf, today } from '../../lib/dates'
import { weekOfParam } from './menu'

export type Week = {
  /** The Monday of the selected week. */
  monday: string
  /** The Monday of the week today is in. */
  current: string
  setMonday: (monday: string) => void
}

/**
 * The week the menu and the shopping list show, kept in the URL (`?semana=YYYY-MM-DD`) so that
 * both tabs share it and it survives a reload. The current week leaves the URL clean.
 */
export function useWeek(): Week {
  const [params, setParams] = useSearchParams()
  const date = today()
  const current = mondayOf(date)
  const setMonday = (next: string) => {
    setParams(
      (existing) => {
        const updated = new URLSearchParams(existing)
        if (next === current) updated.delete('semana')
        else updated.set('semana', next)
        return updated
      },
      { replace: true },
    )
  }
  return { monday: weekOfParam(params.get('semana'), date), current, setMonday }
}
