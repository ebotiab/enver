// Registro: what was done in the last weeks, newest first. A chart of the sessions of each week
// on top, then each workout as a card; tapping one shows what it was, and «Editar» opens the form.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Workout } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatDayMonth, formatDayNumber, mondayOf, today } from '../../lib/dates'
import { BarChart } from '../../ui/BarChart'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { byWeek, logRange, weekBars, weekTitle } from './log'
import { WorkoutCard } from './WorkoutCard'
import { WorkoutForm } from './WorkoutForm'
import { WorkoutSummary } from './WorkoutSummary'

/** What the sheet shows: a new workout's form, or a workout's summary or its form. */
type Open = { kind: 'new' } | { kind: 'summary' | 'edit'; workout: Workout } | null

function sessions(count: number): string {
  return count === 1 ? '1 sesión' : `${count} sesiones`
}

export function LogView() {
  const now = today()
  const workouts = $api.useQuery('get', '/api/workouts', { params: { query: logRange(now) } })
  const [open, setOpen] = useState<Open>(null)
  const timeZone = useProfile().data?.timezone

  if (workouts.isPending) return <Loading />
  if (workouts.isLoadingError) return <LoadError retry={() => void workouts.refetch()} />
  const add = (
    <Button onClick={() => setOpen({ kind: 'new' })}>
      <Plus className="size-5" aria-hidden />
      Registrar entreno
    </Button>
  )
  const range = logRange(now)
  const bars = weekBars(workouts.data, now).map(({ monday, sessions: count }) => {
    const isCurrent = monday === mondayOf(now)
    return {
      key: monday,
      // The day the week starts; the months are in the chart's heading.
      label: formatDayNumber(monday),
      value: count,
      current: isCurrent,
      name: `${isCurrent ? 'Esta semana' : `Semana del ${formatDayMonth(monday, now)}`}: ${sessions(count)}`,
    }
  })

  return (
    <>
      {workouts.data.length === 0 ? (
        <Empty action={add}>No hay entrenos en las últimas ocho semanas.</Empty>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:gap-5">
          <Panel className="px-4 py-2.5">
            <div className="mb-1 flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="text-sm font-medium text-ink-soft">Sesiones por semana</h2>
              <span className="text-xs text-ink-faint">
                {formatDayMonth(range.start, now)} – {formatDayMonth(range.end, now)}
              </span>
            </div>
            <BarChart bars={bars} label="Sesiones por semana" />
          </Panel>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:gap-5">
            {byWeek(workouts.data).map((week, index) => (
              <section key={week.monday} className="min-w-0">
                <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold tracking-tight text-ink-soft">
                    {weekTitle(week.monday, now)}
                  </h2>
                  {/* Next to the newest week, so that the first cards fit on a phone's screen. */}
                  {index === 0 && add}
                </div>
                <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-[repeat(2,minmax(0,1fr))] md:gap-3">
                  {week.workouts.map((workout) => (
                    <li key={workout.id} className="min-w-0">
                      <WorkoutCard
                        workout={workout}
                        timeZone={timeZone}
                        onOpen={() => setOpen({ kind: 'summary', workout })}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={
          open?.kind === 'new'
            ? 'Registrar entreno'
            : open?.kind === 'edit'
              ? 'Editar entreno'
              : (open?.workout.title ?? '')
        }
      >
        {open?.kind === 'summary' && (
          <WorkoutSummary
            workout={open.workout}
            timeZone={timeZone}
            onEdit={() => setOpen({ kind: 'edit', workout: open.workout })}
          />
        )}
        {open && open.kind !== 'summary' && (
          <WorkoutForm
            key={open.kind}
            workout={open.kind === 'edit' ? open.workout : undefined}
            onDone={() => setOpen(null)}
          />
        )}
      </Sheet>
    </>
  )
}
