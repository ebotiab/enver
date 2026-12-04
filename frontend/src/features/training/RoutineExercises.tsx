// The exercises of an opened routine: one row each, with its picture, its name and its numbers as
// figures, and the last load when it has a history. The note, the steps and the chart are in the
// exercise's card, which opens when the row is tapped.
import { ChevronRight, Dumbbell, History, Timer, Weight } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import type { CatalogExercise, ExerciseProgress, Routine } from '../../api/client'
import { cx } from '../../lib/cx'
import { linkedExercise } from './catalog'
import { ExerciseSheet } from './ExerciseSheet'
import { ExerciseThumb } from './ExerciseThumb'
import { lastSessionShort } from './progress'
import { exerciseFigures, type FigureKind } from './routine'

const FIGURE_ICONS: Record<FigureKind, typeof Dumbbell | null> = {
  sets: null,
  load: Weight,
  rest: Timer,
}

/** How each figure is read aloud: the number alone says little. */
const FIGURE_NAMES: Record<FigureKind, string> = {
  sets: 'Series',
  load: 'Carga',
  rest: 'Descanso',
}

export function RoutineExercises({
  routine,
  catalog,
  progress,
}: {
  routine: Routine
  catalog: readonly CatalogExercise[] | undefined
  /** How each exercise went, in the routine's order; nothing while it is on its way. */
  progress: readonly ExerciseProgress[] | undefined
}) {
  const exercises = routine.exercises ?? []
  // The card stays mounted with the last exercise shown, so that it closes without a jump.
  const [shown, setShown] = useState(0)
  const [open, setOpen] = useState(false)
  const chosen = exercises[shown] ?? exercises[0]

  return (
    <>
      <ol aria-label={`Ejercicios de ${routine.name}`} className="grid grid-cols-[minmax(0,1fr)]">
        {exercises.map((exercise, index) => {
          const last = progress?.[index]?.last
          return (
            // Exercises have no id and may repeat: their place in the list identifies them.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={index} className="border-t border-line first:border-t-0">
              <button
                type="button"
                onClick={() => {
                  setShown(index)
                  setOpen(true)
                }}
                className="flex min-h-16 w-full min-w-0 items-center gap-3 py-2 text-left"
              >
                <ExerciseThumb exercise={exercise} catalog={catalog} size="row" />
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="line-clamp-2 leading-snug font-medium [overflow-wrap:anywhere]">
                    {exercise.name}
                  </span>
                  <span className="flex min-w-0 flex-wrap gap-1.5">
                    {exerciseFigures(exercise).map((figure) => (
                      <Figure key={figure.kind} icon={FIGURE_ICONS[figure.kind]}>
                        <span className="sr-only">{FIGURE_NAMES[figure.kind]}: </span>
                        {figure.text}
                      </Figure>
                    ))}
                    {last && (
                      <Figure icon={History} accent>
                        <span className="sr-only">Última vez: </span>
                        {lastSessionShort(last)}
                      </Figure>
                    )}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-faint" aria-hidden />
              </button>
            </li>
          )
        })}
      </ol>
      {chosen && (
        <ExerciseSheet
          open={open}
          onClose={() => setOpen(false)}
          exercise={chosen}
          linked={linkedExercise(catalog, chosen.catalog_id)}
          progress={progress?.[shown]}
        />
      )}
    </>
  )
}

/** One number of an exercise, as a small token: "4 × 8-10", "40 kg", "90 s". */
function Figure({
  icon: Icon,
  accent = false,
  children,
}: {
  icon: typeof Dumbbell | null
  accent?: boolean
  children: ReactNode
}) {
  return (
    <span
      className={cx(
        'inline-flex max-w-full min-w-0 items-center gap-1 rounded-md px-2 py-0.5 text-sm tabular-nums',
        accent ? 'bg-accent-soft font-medium text-accent' : 'bg-paper text-ink-soft',
      )}
    >
      {Icon && <Icon className="size-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
    </span>
  )
}
