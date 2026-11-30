import { ChevronLeft, ChevronRight } from 'lucide-react'

import { addDays, formatWeek } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import type { Week } from './useWeek'

/** The selected week and the way to another one, above the menu and the shopping list. */
export function WeekNav({ week }: { week: Week }) {
  const { monday, current, setMonday } = week
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center">
        <IconButton label="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}>
          <ChevronLeft className="size-5" aria-hidden />
        </IconButton>
        <IconButton label="Semana siguiente" onClick={() => setMonday(addDays(monday, 7))}>
          <ChevronRight className="size-5" aria-hidden />
        </IconButton>
        <h2 className="ml-1 text-lg font-semibold tracking-tight">{formatWeek(monday)}</h2>
      </div>
      {monday !== current && (
        <Button variant="outline" onClick={() => setMonday(current)}>
          Esta semana
        </Button>
      )}
    </div>
  )
}
