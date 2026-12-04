// The small picture of a routine's exercise in the routines list: the catalog's picture when the
// exercise is linked to it, and the neutral icon of `ExercisePicture` when it is not or when the
// catalog no longer has it, so that a list never shows a gap or a broken image.
import type { CatalogExercise, Exercise } from '../../api/client'
import { linkedExercise } from './catalog'
import { ExercisePicture } from './ExercisePicture'

const SIZES = {
  // A row of an opened routine.
  row: 'sm',
  // A tile of a routine's strip: as wide as its column, 4:3.
  tile: 'lg',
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
  const linked = linkedExercise(catalog, exercise.catalog_id)
  // Linked and the catalog still on its way: an empty frame. Anything else without a picture: icon.
  const waiting = Boolean(exercise.catalog_id) && catalog === undefined
  return <ExercisePicture exercise={waiting ? undefined : (linked ?? null)} size={SIZES[size]} />
}
