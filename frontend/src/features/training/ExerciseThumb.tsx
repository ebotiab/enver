// The small picture of a routine's exercise in the routines list: the catalog's picture when the
// exercise is linked to it, and a neutral icon when it is not, when the catalog no longer has it
// or when the picture fails to load, so that a list never shows a gap or a broken image.
import { Dumbbell } from 'lucide-react'
import { useState } from 'react'

import type { CatalogExercise, Exercise } from '../../api/client'
import { cx } from '../../lib/cx'
import { linkedExercise, thumbnail } from './catalog'
import { ExercisePicture } from './ExercisePicture'

const SIZES = {
  // A row of an opened routine.
  row: { frame: 'h-12 w-16 rounded-md', picture: 'sm' },
  // A tile of a routine's strip: as wide as its column, 4:3.
  tile: { frame: 'aspect-[4/3] w-full rounded-xl', picture: 'lg' },
} as const

export function ExerciseThumb({
  exercise,
  catalog,
  size,
}: {
  exercise: Exercise
  /** The catalog, or nothing while it is on its way (then an empty frame of the same size). */
  catalog: readonly CatalogExercise[] | undefined
  size: keyof typeof SIZES
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const { frame, picture } = SIZES[size]
  const linked = linkedExercise(catalog, exercise.catalog_id)
  const src = linked ? thumbnail(linked) : null
  const waiting = Boolean(exercise.catalog_id) && catalog === undefined
  if (waiting) return <span aria-hidden className={cx('block shrink-0 bg-line', frame)} />
  if (!linked || !src || failed === src) {
    return (
      <span
        aria-hidden
        className={cx('flex shrink-0 items-center justify-center bg-line text-ink-faint', frame)}
      >
        <Dumbbell className="size-5" />
      </span>
    )
  }
  return (
    // An image's error does not bubble in the page, but React passes it to its parents.
    <span
      className={cx('block shrink-0', size === 'tile' && 'w-full')}
      onErrorCapture={() => setFailed(src)}
    >
      <ExercisePicture exercise={linked} size={picture} />
    </span>
  )
}
