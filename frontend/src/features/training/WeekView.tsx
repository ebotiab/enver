// The week at a glance: how many sessions are done as a meter, a strip of seven days with a mark
// per routine, and the day picked in it below (today's routine as a card to start from). Each
// routine has its own mark, because each one is logged on its own. The guidelines in force are
// folded to their titles.
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react'
import { useState } from 'react'

import { $api, type Routine } from '../../api/client'
import { addDays, formatDayMonth, formatWeek, mondayOf, today } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { Chip } from '../../ui/Chip'
import { Meter } from '../../ui/Meter'
import { Empty, LoadError, Loading } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { DayPanel, type Editing } from './DayPanel'
import { GuidelineFolds } from './GuidelineFolds'
import { forWeek } from './guidelines'
import { formatWeekSummary, weekPlan, weekSummary, type DayPlan } from './week'
import { WeekStrip } from './WeekStrip'
import { WorkoutForm } from './WorkoutForm'

type Props = {
  /** Go to where routines are created, offered when there is nothing to plan with. */
  onPlan: () => void
  /** Start a guided workout of a routine. */
  onStart: (routine: Routine) => void
}

export function WeekView({ onPlan, onStart }: Props) {
  const date = today()
  const [monday, setMonday] = useState(() => mondayOf(date))
  const [picked, setPicked] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const routines = $api.useQuery('get', '/api/routines')
  const workouts = $api.useQuery('get', '/api/workouts', {
    params: { query: { start: monday, end: addDays(monday, 6) } },
  })
  const guidelines = $api.useQuery('get', '/api/guidelines')
  const pinned = forWeek(guidelines.data ?? [], monday, date)
  const thisWeek = monday === mondayOf(date)
  const goTo = (next: string) => {
    setMonday(next)
    setPicked(null)
  }

  const header = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <div className="flex min-w-0 flex-1 items-center">
        <IconButton label="Semana anterior" onClick={() => goTo(addDays(monday, -7))}>
          <ChevronLeft className="size-5" aria-hidden />
        </IconButton>
        <IconButton label="Semana siguiente" onClick={() => goTo(addDays(monday, 7))}>
          <ChevronRight className="size-5" aria-hidden />
        </IconButton>
        <h2 className="ml-1 min-w-0 font-semibold tracking-tight">
          <span className="sr-only">{formatWeek(monday)}</span>
          <span aria-hidden>
            {formatDayMonth(monday, date)} – {formatDayMonth(addDays(monday, 6), date)}
          </span>
        </h2>
      </div>
      {!thisWeek && (
        <Button variant="outline" size="sm" onClick={() => goTo(mondayOf(date))}>
          Esta semana
        </Button>
      )}
    </div>
  )

  let body
  if (routines.isPending || workouts.isPending) body = <Loading />
  else if (routines.isLoadingError || workouts.isLoadingError) {
    body = (
      <LoadError
        retry={() => {
          void routines.refetch()
          void workouts.refetch()
        }}
      />
    )
  } else if (routines.data.length === 0 && workouts.data.length === 0) {
    body = (
      <Empty action={<Button onClick={onPlan}>Crear una rutina</Button>}>
        Todavía no tienes rutinas. Crea una y elige sus días.
      </Empty>
    )
  } else {
    const days = weekPlan(monday, routines.data, workouts.data, date)
    const selected =
      days.find((day) => day.day === picked) ??
      days.find((day) => day.day === date) ??
      (days[0] as DayPlan)
    body = (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 lg:gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-x-8">
        <div className="grid content-start gap-3 lg:col-start-1 lg:row-start-1">
          <Progress days={days} />
          <WeekStrip days={days} date={date} selected={selected.day} onSelect={setPicked} />
        </div>
        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <DayPanel day={selected} date={date} onEdit={setEditing} onStart={onStart} />
        </div>
        {pinned.length > 0 && (
          <div className="lg:col-start-1 lg:row-start-2">
            <GuidelineFolds
              guidelines={pinned}
              routines={routines.data}
              label="Indicaciones de la semana"
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
        {header}
        {body}
      </div>
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing && 'workout' in editing ? 'Editar entreno' : 'Registrar entreno'}
      >
        {editing && 'workout' in editing && (
          <WorkoutForm workout={editing.workout} onDone={() => setEditing(null)} />
        )}
        {editing && 'routine' in editing && (
          <WorkoutForm
            routine={editing.routine}
            day={editing.day}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}

/** The sessions of the week done out of those planned, as a big number and a meter. */
function Progress({ days }: { days: DayPlan[] }) {
  const summary = weekSummary(days)
  if (summary.total === 0 && summary.minutes === 0) return null
  return (
    <div className="flex items-center gap-3">
      {summary.total > 0 && (
        <>
          <p className="flex shrink-0 items-baseline gap-1" aria-hidden>
            <span className="font-display text-2xl leading-none font-semibold tabular-nums">
              {summary.done}
              <span className="text-ink-faint">/{summary.total}</span>
            </span>
            <span className="text-sm text-ink-soft">sesiones</span>
          </p>
          <div className="min-w-0 flex-1">
            <Meter
              value={summary.done}
              max={summary.total}
              label="Sesiones de la semana"
              text={formatWeekSummary(summary)}
            />
          </div>
        </>
      )}
      {summary.minutes > 0 && (
        <Chip icon={Clock} className="ml-auto shrink-0">
          {summary.minutes} min
        </Chip>
      )}
    </div>
  )
}
