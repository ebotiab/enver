// The week: what is planned each day and what happened with it. Each routine is its own row with
// its own state, because each one is logged on its own.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'

import { $api, type Routine, type Workout } from '../../api/client'
import { cx } from '../../lib/cx'
import {
  addDays,
  formatDayMonth,
  formatWeek,
  formatWeekday,
  mondayOf,
  today,
} from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import {
  formatWeekSummary,
  performed,
  routinePlan,
  weekPlan,
  weekSummary,
  workoutResult,
  type PlannedRoutine,
} from './week'
import { StartButton } from './GuidedWorkout'
import { GuidelineNotes } from './GuidelineNotes'
import { forWeek } from './guidelines'
import { WorkoutForm } from './WorkoutForm'

type Editing = { workout: Workout } | { routine: Routine; day: string } | null

type Props = {
  /** Go to where routines are created, offered when there is nothing to plan with. */
  onPlan: () => void
  /** Start a guided workout of a routine. */
  onStart: (routine: Routine) => void
}

export function WeekView({ onPlan, onStart }: Props) {
  const date = today()
  const [monday, setMonday] = useState(() => mondayOf(date))
  const [editing, setEditing] = useState<Editing>(null)
  const routines = $api.useQuery('get', '/api/routines')
  const workouts = $api.useQuery('get', '/api/workouts', {
    params: { query: { start: monday, end: addDays(monday, 6) } },
  })
  const guidelines = $api.useQuery('get', '/api/guidelines')
  const pinned = forWeek(guidelines.data ?? [], monday, date)

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center">
          <IconButton label="Semana anterior" onClick={() => setMonday(addDays(monday, -7))}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <IconButton label="Semana siguiente" onClick={() => setMonday(addDays(monday, 7))}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
          <h2 className="ml-1 text-lg font-semibold tracking-tight">{formatWeek(monday)}</h2>
        </div>
        {monday !== mondayOf(date) && (
          <Button variant="outline" size="sm" onClick={() => setMonday(mondayOf(date))}>
            Esta semana
          </Button>
        )}
      </div>

      {pinned.length > 0 && (
        <div className="mb-4">
          <GuidelineNotes
            guidelines={pinned}
            routines={routines.data}
            label="Indicaciones de la semana"
          />
        </div>
      )}

      {routines.isPending || workouts.isPending ? (
        <Loading />
      ) : routines.isLoadingError || workouts.isLoadingError ? (
        <LoadError
          retry={() => {
            void routines.refetch()
            void workouts.refetch()
          }}
        />
      ) : routines.data.length === 0 && workouts.data.length === 0 ? (
        <Empty action={<Button onClick={onPlan}>Crear una rutina</Button>}>
          Todavía no tienes rutinas. Crea una y elige sus días para planificar la semana.
        </Empty>
      ) : (
        <Days
          days={weekPlan(monday, routines.data, workouts.data, date)}
          date={date}
          onEdit={setEditing}
          onStart={onStart}
        />
      )}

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

function Days({
  days,
  date,
  onEdit,
  onStart,
}: {
  days: ReturnType<typeof weekPlan>
  date: string
  onEdit: (editing: Editing) => void
  onStart: (routine: Routine) => void
}) {
  return (
    <>
      <p className="mb-3 text-ink-soft">{formatWeekSummary(weekSummary(days))}</p>
      <Panel className="divide-y divide-line">
        {days.map(({ day, planned, others }) => {
          const isToday = day === date
          return (
            <div key={day} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 px-4 py-3">
              <p className={cx('pt-1.5', day < date && 'text-ink-faint')}>
                <span className={cx('block font-display font-semibold', isToday && 'text-accent')}>
                  {isToday ? 'Hoy' : formatWeekday(day).slice(0, 3)}
                </span>
                <span className="block text-sm text-ink-soft">{formatDayMonth(day)}</span>
              </p>
              <ul className="grid content-start gap-1.5">
                {planned.map((entry) => (
                  <li key={entry.routine.id}>
                    <Planned entry={entry} day={day} onEdit={onEdit} onStart={onStart} />
                  </li>
                ))}
                {others.map((workout) => (
                  <li key={workout.id}>
                    <Logged workout={workout} onEdit={onEdit} />
                  </li>
                ))}
                {planned.length === 0 && others.length === 0 && (
                  <li className="py-1.5 text-ink-faint">Descanso</li>
                )}
              </ul>
            </div>
          )
        })}
      </Panel>
    </>
  )
}

/** One routine on one day, in the state it is in. */
function Planned({
  entry: { routine, state, workout },
  day,
  onEdit,
  onStart,
}: {
  entry: PlannedRoutine
  day: string
  onEdit: (editing: Editing) => void
  onStart: (routine: Routine) => void
}) {
  if (workout) return <Logged workout={workout} onEdit={onEdit} />
  if (state === 'paused') {
    return (
      <div className="px-3 py-1.5 text-ink-soft">
        <span className="block font-medium">{routine.name}</span>
        <span className="block text-sm">{routine.pause_note || 'En pausa'}</span>
      </div>
    )
  }
  if (state === 'missed') {
    // A past day can still be logged late: the whole row opens the form.
    return (
      <button
        type="button"
        onClick={() => onEdit({ routine, day })}
        className="w-full rounded-lg border border-dashed border-line px-3 py-1.5 text-left hover:border-ink-faint"
      >
        <span className="block font-medium">{routine.name}</span>
        <span className="block text-sm text-ink-soft">Sin registrar</span>
      </button>
    )
  }
  const plan = routinePlan(routine)
  return (
    // The buttons go below the name when the row is too narrow for both.
    <div className="flex flex-wrap items-center gap-2 py-0.5 pl-3">
      <div className="min-w-0 flex-[1_1_10rem]">
        <span className="block font-medium">{routine.name}</span>
        {plan && <span className="block text-sm text-ink-soft">{plan}</span>}
      </div>
      {state === 'due' && (
        <div className="flex gap-2">
          <StartButton routine={routine} onStart={onStart} />
          <Button variant="outline" onClick={() => onEdit({ routine, day })}>
            Registrar
          </Button>
        </div>
      )}
    </div>
  )
}

/** A workout that was logged; tapping it opens it to correct it. */
function Logged({ workout, onEdit }: { workout: Workout; onEdit: (editing: Editing) => void }) {
  return (
    <button
      type="button"
      onClick={() => onEdit({ workout })}
      className={cx(
        'w-full rounded-lg border-l-[3px] px-3 py-1.5 text-left',
        performed(workout) ? 'border-accent bg-accent-soft' : 'border-line text-ink-soft',
      )}
    >
      <span className="block font-medium">{workout.title}</span>
      <span className="block text-sm text-ink-soft">{workoutResult(workout)}</span>
    </button>
  )
}
