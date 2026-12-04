// Today's routine as the card to start from: its name, the pictures of its exercises, how many
// and how long as chips, and one big button to start (or go on with) the guided workout. Logging
// it by hand is the second action.
import { CalendarCheck, Clock, Dumbbell, ListChecks } from 'lucide-react'

import type { Routine } from '../../api/client'
import { Button } from '../../ui/Button'
import { Chip } from '../../ui/Chip'
import { Panel } from '../../ui/Page'
import { ExerciseThumb } from './ExerciseThumb'
import { StartButton } from './GuidedWorkout'
import { useCatalog } from './useCatalog'
import { pictureStrip } from './week'

/** At most this many tiles: the pictures and, past them, the count of the rest. */
const TILES = 5

export function RoutineCard({
  routine,
  today = false,
  onStart,
  onLog,
}: {
  routine: Routine
  /** Planned for today: the card says so with a chip. */
  today?: boolean
  onStart: (routine: Routine) => void
  onLog: () => void
}) {
  const catalog = useCatalog()
  const exercises = routine.exercises ?? []
  const pictured = exercises.some((exercise) => exercise.catalog_id)
  const { shown, more } = pictureStrip(exercises, TILES)
  return (
    <article aria-label={routine.name}>
      <Panel className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3">
        <div className="flex items-start gap-3">
          <h3 className="min-w-0 flex-1 font-display text-xl leading-tight font-semibold [overflow-wrap:anywhere]">
            {routine.name}
          </h3>
          {!pictured && (
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent"
            >
              <Dumbbell className="size-5" />
            </span>
          )}
        </div>
        {pictured && (
          <ul aria-label="Ejercicios" className="grid grid-cols-[repeat(5,minmax(0,1fr))] gap-1.5">
            {shown.map((exercise, place) => {
              return (
                // Two exercises of a routine can share a name: their place tells them apart.
                // oxlint-disable-next-line react/no-array-index-key
                <li key={place} className="min-w-0">
                  <ExerciseThumb exercise={exercise} catalog={catalog.data} size="tile" />
                  <span className="sr-only">{exercise.name}</span>
                </li>
              )
            })}
            {more > 0 && (
              <li className="flex aspect-[4/3] min-w-0 items-center justify-center rounded-xl bg-accent-soft font-display text-lg font-semibold text-accent">
                +{more}
                <span className="sr-only"> más</span>
              </li>
            )}
          </ul>
        )}
        {(today || exercises.length > 0 || routine.target_minutes) && (
          <div className="flex flex-wrap gap-2">
            {today && (
              <Chip icon={CalendarCheck} tone="accent">
                Hoy
              </Chip>
            )}
            {exercises.length > 0 && (
              <Chip icon={ListChecks}>
                {exercises.length === 1 ? '1 ejercicio' : `${exercises.length} ejercicios`}
              </Chip>
            )}
            {routine.target_minutes ? <Chip icon={Clock}>{routine.target_minutes} min</Chip> : null}
          </div>
        )}
        <div className="flex gap-2">
          <StartButton routine={routine} onStart={onStart} className="min-h-12 flex-1 text-lg" />
          <Button
            variant={exercises.length > 0 ? 'outline' : 'primary'}
            className={exercises.length > 0 ? 'min-h-12' : 'min-h-12 flex-1 text-lg'}
            onClick={onLog}
          >
            Registrar
          </Button>
        </div>
      </Panel>
    </article>
  )
}
