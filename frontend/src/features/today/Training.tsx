// Home's "Entrenar": today's routines, each with a mark, a few chips and, while it is still to do,
// a big button to start the guided workout (in Deporte) and logging by hand as the second action.
import { Clock, ListChecks } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { $api, type Today, type Workout } from '../../api/client'
import { accent } from '../../app/areas'
import { cx } from '../../lib/cx'
import { Button } from '../../ui/Button'
import { Chip } from '../../ui/Chip'
import { Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { DayMark } from '../training/DayMark'
import { StartButton } from '../training/GuidedWorkout'
import { STATUS_LABELS } from '../training/labels'
import { PauseFold } from '../training/PauseFold'
import { MARK_LABELS, performed, type Mark } from '../training/week'
import { WorkoutForm } from '../training/WorkoutForm'

type TodayRoutine = Today['routines'][number]

export function Training({ data }: { data: Today }) {
  const [logging, setLogging] = useState<TodayRoutine | null>(null)
  const navigate = useNavigate()
  // The whole routine, to know whether a guided workout was left half done on this device.
  const routines = $api.useQuery('get', '/api/routines')
  if (data.routines.length === 0 && data.other_workouts.length === 0) return null
  return (
    <Section title="Entrenar" className="mt-8">
      <div style={accent('training')}>
        <Panel className="divide-y divide-line">
          {inOrder(data.routines).map((routine) => {
            const full = routines.data?.find((candidate) => candidate.id === routine.id)
            const due = !routine.workout && !routine.paused
            const startable = due && full !== undefined && (full.exercises ?? []).length > 0
            const mark: Mark = routine.workout
              ? performed(routine.workout)
                ? 'done'
                : 'skipped'
              : routine.paused
                ? 'paused'
                : 'due'
            return (
              <div
                key={routine.id}
                data-routine
                className={cx(
                  'grid grid-cols-[minmax(0,1fr)] gap-3',
                  // A row on hold is all button, its padding included, so all of it opens.
                  mark !== 'paused' && 'px-4 py-3',
                )}
              >
                <PauseFold
                  note={mark === 'paused' ? (routine.pause_note ?? '') : ''}
                  className={cx(
                    'flex w-full flex-wrap items-center gap-x-3 gap-y-1',
                    mark === 'paused' && 'min-h-13 px-4 py-3',
                  )}
                >
                  <DayMark mark={mark} size="md" />
                  <span className="min-w-0 flex-[1_1_9rem] font-medium [overflow-wrap:anywhere]">
                    <span aria-hidden>{routine.name}</span>
                    <span className="sr-only">{`${routine.name}, ${MARK_LABELS[mark]}`}</span>
                  </span>
                  <span className="ml-auto flex flex-wrap justify-end gap-1.5">
                    {routine.workout ? (
                      <WorkoutChips workout={routine.workout} />
                    ) : routine.paused ? (
                      // Already in the row's name: said once.
                      <span aria-hidden>
                        <Chip>En pausa</Chip>
                      </span>
                    ) : (
                      <>
                        {routine.exercise_count > 0 && (
                          <Chip icon={ListChecks}>
                            {routine.exercise_count === 1
                              ? '1 ejercicio'
                              : `${routine.exercise_count} ejercicios`}
                          </Chip>
                        )}
                        {routine.target_minutes ? (
                          <Chip icon={Clock}>{routine.target_minutes} min</Chip>
                        ) : null}
                      </>
                    )}
                  </span>
                </PauseFold>
                {due && (
                  <div className="flex gap-2">
                    {startable && (
                      <StartButton
                        routine={full}
                        onStart={(chosen) => void navigate(`/deporte?entreno=${chosen.id}`)}
                        className="flex-1"
                      />
                    )}
                    <Button
                      variant={startable ? 'outline' : 'primary'}
                      className={startable ? undefined : 'flex-1'}
                      onClick={() => setLogging(routine)}
                    >
                      Registrar
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
          {data.other_workouts.map((workout) => (
            <div key={workout.id} className="flex items-center gap-3 px-4 py-3">
              <DayMark mark={performed(workout) ? 'done' : 'skipped'} size="md" />
              <p className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">{workout.title}</p>
              <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                <WorkoutChips workout={workout} />
              </span>
            </div>
          ))}
        </Panel>
        <Sheet open={logging !== null} onClose={() => setLogging(null)} title="Registrar entreno">
          {logging && (
            <WorkoutForm routine={logging} day={data.date} onDone={() => setLogging(null)} />
          )}
        </Sheet>
      </div>
    </Section>
  )
}

/** What is to do first, then what was done, and what is on hold last. */
function inOrder(routines: TodayRoutine[]): TodayRoutine[] {
  const rank = (routine: TodayRoutine) =>
    routine.paused && !routine.workout ? 2 : routine.workout ? 1 : 0
  return [...routines].sort((a, b) => rank(a) - rank(b))
}

/** How a logged workout went, as chips: its result (when not simply done) and its minutes. */
function WorkoutChips({ workout }: { workout: Workout }) {
  return (
    <>
      {workout.status !== 'done' && <Chip>{STATUS_LABELS[workout.status]}</Chip>}
      {workout.minutes ? <Chip icon={Clock}>{workout.minutes} min</Chip> : null}
    </>
  )
}
