// What a workout was, read at a glance before any form: its figures in big, its sets grouped by
// exercise with reps × load, its note folded to two lines, and «Editar» to change or delete it.
// A workout with nothing noted still shows its day and how it went, and says that it has no sets.
import { Pencil } from 'lucide-react'

import { $api, type Exercise, type Workout } from '../../api/client'
import { formatLongDay } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { Figure } from '../../ui/Figure'
import { ClampedText } from './ClampedText'
import { DayMark } from './DayMark'
import { ExerciseThumb } from './ExerciseThumb'
import { FACT_ICONS } from './factIcons'
import { setGroups, workoutFacts } from './log'
import { exercisesOf } from './progress'
import { useCatalog } from './useCatalog'
import { performed } from './week'
import { StatusNote } from './WorkoutCard'

/** The exercise as a routine has it, linked to the catalog, or just its name. */
function asExercise(name: string, linked: readonly Exercise[]): Exercise {
  return (
    linked.find((exercise) => exercise.name === name) ?? {
      name,
      reps: '',
      load: '',
      notes: '',
    }
  )
}

export function WorkoutSummary({
  workout,
  timeZone,
  onEdit,
}: {
  workout: Workout
  timeZone?: string | null
  onEdit: () => void
}) {
  const facts = workoutFacts(workout, timeZone)
  const groups = exercisesOf(workout.sets ?? [])
  const routines = $api.useQuery('get', '/api/routines')
  // Pictures only for exercises a routine links to the catalog: never one per set.
  const linked = (routines.data ?? [])
    .flatMap((routine) => routine.exercises ?? [])
    .filter((exercise) => exercise.catalog_id)
  const catalog = useCatalog()

  return (
    <div className="grid min-w-0 gap-4">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-soft">
        <span className="inline-flex items-center gap-2">
          <DayMark mark={performed(workout) ? 'done' : 'skipped'} />
          {formatLongDay(workout.day)}
        </span>
        <StatusNote workout={workout} />
      </p>

      {facts.length > 0 && (
        // An odd last figure takes the whole row: no gap is left.
        <dl className="grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
          {facts.map((fact) => (
            <Figure
              key={fact.key}
              icon={FACT_ICONS[fact.key]}
              label={fact.label}
              value={fact.value}
            />
          ))}
        </dl>
      )}

      {groups.length > 0 && (
        <ul aria-label="Series por ejercicio" className="grid gap-2">
          {groups.map((group, index) => {
            const labels = setGroups(group.sets)
            const count = group.sets.length
            return (
              <li
                // The same exercise can come back later in a workout.
                key={`${index}-${group.exercise}`}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-xl border border-line px-3 py-2"
              >
                <ExerciseThumb
                  exercise={asExercise(group.exercise, linked)}
                  catalog={catalog.data}
                  size="row"
                />
                <div className="grid min-w-0 gap-1.5">
                  <div className="flex min-w-0 items-baseline justify-between gap-3">
                    <p className="min-w-0 font-medium [overflow-wrap:anywhere]">{group.exercise}</p>
                    <span className="shrink-0 text-sm text-ink-soft">
                      {count === 1 ? '1 serie' : `${count} series`}
                    </span>
                  </div>
                  {labels.length > 0 && (
                    <p className="flex min-w-0 flex-wrap gap-1.5">
                      {labels.map(({ label, count: times }, at) => (
                        <span
                          key={at}
                          className="rounded-md bg-paper px-1.5 py-0.5 text-sm whitespace-nowrap tabular-nums"
                        >
                          {/* All sets alike: the number of sets beside the name says how many. */}
                          {times > 1 && labels.length > 1 && (
                            <span className="mr-1 font-semibold text-accent">{times}×</span>
                          )}
                          {label}
                        </span>
                      ))}
                    </p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {workout.notes.trim() && <ClampedText text={workout.notes} className="text-ink-soft" />}
      {groups.length === 0 && !workout.notes.trim() && (
        <p className="text-ink-faint">Sin series ni notas</p>
      )}

      <Button onClick={onEdit} className="justify-self-start">
        <Pencil className="size-4" aria-hidden />
        Editar
      </Button>
    </div>
  )
}
