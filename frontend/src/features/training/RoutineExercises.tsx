// The exercises of an opened routine: one row each, with its picture, its name and its numbers in
// one line, and the last load when it has a history. The note, the steps and the chart are in the
// exercise's card, which opens when the row is tapped; a row with nothing behind it opens nothing.
import { ChevronRight, History } from 'lucide-react'
import { Fragment, useState } from 'react'

import type { CatalogExercise, Exercise, ExerciseProgress, Routine } from '../../api/client'
import { cx } from '../../lib/cx'
import { linkedExercise } from './catalog'
import { ExerciseSheet } from './ExerciseSheet'
import { ExerciseThumb } from './ExerciseThumb'
import { lastSessionShort } from './progress'
import { exerciseFigures, type FigureKind } from './routine'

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
          const done = progress?.[index]
          const linked = linkedExercise(catalog, exercise.catalog_id)
          const content = (
            <>
              <ExerciseThumb exercise={exercise} catalog={catalog} size="row" />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="line-clamp-2 leading-snug font-medium [overflow-wrap:anywhere]">
                  {exercise.name}
                </span>
                <Figures exercise={exercise} last={done?.last ?? null} />
              </span>
            </>
          )
          return (
            // Exercises have no id and may repeat: their place in the list identifies them.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={index} className="border-t border-line first:border-t-0">
              {hasCard(exercise, linked, done) ? (
                <button
                  type="button"
                  onClick={() => {
                    setShown(index)
                    setOpen(true)
                  }}
                  className={cx(ROW, 'text-left')}
                >
                  {content}
                  <ChevronRight className="size-5 shrink-0 text-ink-faint" aria-hidden />
                </button>
              ) : (
                <div className={ROW}>{content}</div>
              )}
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

const ROW = 'flex min-h-14 w-full min-w-0 items-center gap-3 py-2'

/**
 * Whether the exercise's card would show anything: the catalog's pictures and steps, a note or a
 * past session. Without any, it would be a title alone, so the row does not open it.
 */
function hasCard(
  exercise: Exercise,
  linked: CatalogExercise | undefined,
  progress: ExerciseProgress | undefined,
): boolean {
  return (
    Boolean(linked) ||
    exercise.notes.trim() !== '' ||
    Boolean(progress?.last) ||
    (progress?.history.length ?? 0) > 0
  )
}

/**
 * "4 × 8-10 · 18 kg · 90 s" in one line of plain figures, each read aloud with what it is, and
 * below it, only when there is one, the last load in the area's colour.
 */
function Figures({ exercise, last }: { exercise: Exercise; last: ExerciseProgress['last'] }) {
  const figures = exerciseFigures(exercise)
  return (
    <>
      {figures.length > 0 && (
        <span className="text-sm leading-5 text-ink-soft tabular-nums [overflow-wrap:anywhere]">
          {figures.map((figure, place) => (
            <Fragment key={figure.kind}>
              {place > 0 && <Dot />}
              <span className="inline-block max-w-full">
                <span className="sr-only">{FIGURE_NAMES[figure.kind]}: </span>
                <span>{figure.text}</span>
              </span>
            </Fragment>
          ))}
        </span>
      )}
      {last && (
        <span className="flex min-w-0 items-center gap-1 text-sm leading-5 font-medium text-accent tabular-nums">
          <History className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only">Última vez: </span>
          <span className="min-w-0 [overflow-wrap:anywhere]">{lastSessionShort(last)}</span>
        </span>
      )}
    </>
  )
}

function Dot() {
  return (
    <span aria-hidden className="px-1.5 text-ink-faint">
      ·
    </span>
  )
}
