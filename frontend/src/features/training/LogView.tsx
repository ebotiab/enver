// Registro: what was done in the last weeks, newest first.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Workout } from '../../api/client'
import { useProfile } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatWeek, today } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { byWeek, logRange, workoutDetail } from './log'
import { performed } from './week'
import { WorkoutForm } from './WorkoutForm'

export function LogView() {
  const workouts = $api.useQuery('get', '/api/workouts', {
    params: { query: logRange(today()) },
  })
  const [editing, setEditing] = useState<Workout | 'new' | null>(null)
  const timeZone = useProfile().data?.timezone

  if (workouts.isPending) return <Loading />
  if (workouts.isLoadingError) return <LoadError retry={() => void workouts.refetch()} />
  const add = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Registrar entreno
    </Button>
  )

  return (
    <>
      {workouts.data.length === 0 ? (
        <Empty action={add}>No hay entrenos en las últimas ocho semanas.</Empty>
      ) : (
        <>
          {add}
          {byWeek(workouts.data).map((week) => (
            <Section key={week.monday} title={formatWeek(week.monday)}>
              <Panel className="divide-y divide-line overflow-hidden">
                {week.workouts.map((workout) => (
                  <button
                    key={workout.id}
                    type="button"
                    onClick={() => setEditing(workout)}
                    className="block w-full px-4 py-3 text-left hover:bg-accent-soft"
                  >
                    <span
                      className={cx('block font-medium', !performed(workout) && 'text-ink-soft')}
                    >
                      {workout.title}
                    </span>
                    <span className="block text-sm text-ink-soft">
                      {workoutDetail(workout, timeZone)}
                    </span>
                  </button>
                ))}
              </Panel>
            </Section>
          ))}
        </>
      )}
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Registrar entreno' : 'Editar entreno'}
      >
        {editing && (
          <WorkoutForm
            workout={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}
