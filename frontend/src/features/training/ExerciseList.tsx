// The routine's exercises during a guided workout, each with its picture and where it stands, to
// jump to any of them: the machine of the next one is taken, so another goes first.
import { Check } from 'lucide-react'

import type { CatalogExercise, Exercise } from '../../api/client'
import { cx } from '../../lib/cx'
import { Sheet } from '../../ui/Sheet'
import { linkedExercise } from './catalog'
import { ExercisePicture } from './ExercisePicture'
import { NoPictureSmall } from './ExerciseMotion'
import type { ExerciseState } from './guided'

const STATE_LABEL: Record<ExerciseState, string> = {
  done: 'hecho',
  started: 'empezado',
  pending: 'pendiente',
}

type Props = {
  open: boolean
  onClose: () => void
  exercises: readonly Exercise[]
  catalog: readonly CatalogExercise[] | undefined
  current: number
  /** Each exercise's sets ticked and sets in all, by its place. */
  sets: { done: number; total: number; state: ExerciseState }[]
  onChoose: (index: number) => void
}

export function ExerciseList({
  open,
  onClose,
  exercises,
  catalog,
  current,
  sets,
  onChoose,
}: Props) {
  return (
    <Sheet open={open} onClose={onClose} title="Ejercicios">
      <ol className="grid gap-2">
        {exercises.map((exercise, index) => {
          const linked = linkedExercise(catalog, exercise.catalog_id)
          const counted = sets[index] ?? { done: 0, total: 0, state: 'pending' as const }
          const here = index === current
          return (
            // Two exercises of a routine can share a name: their place tells them apart.
            // oxlint-disable-next-line react/no-array-index-key
            <li key={index}>
              <button
                type="button"
                aria-current={here ? 'step' : undefined}
                onClick={() => onChoose(index)}
                className={cx(
                  'flex min-h-16 w-full items-center gap-3 rounded-xl border px-2 py-2 text-left transition-colors',
                  here ? 'border-accent bg-accent-soft' : 'border-line hover:border-ink-faint',
                )}
              >
                {exercise.catalog_id && linked ? (
                  <ExercisePicture exercise={linked} size="sm" />
                ) : (
                  <NoPictureSmall />
                )}
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-medium [overflow-wrap:anywhere]">
                    {exercise.name}
                  </span>
                  <span className="sr-only">, {STATE_LABEL[counted.state]}</span>
                </span>
                {counted.state === 'done' ? (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
                    <Check className="size-5" strokeWidth={3} aria-hidden />
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className={cx(
                      'shrink-0 px-1 text-base tabular-nums',
                      counted.state === 'started' ? 'font-semibold text-accent' : 'text-ink-faint',
                    )}
                  >
                    {counted.done}/{counted.total}
                  </span>
                )}
              </button>
            </li>
          )
        })}
      </ol>
    </Sheet>
  )
}
