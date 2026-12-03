// The picture of an exercise of the catalog, in the one frame every list uses: 4:3, covered,
// so a tall picture and a wide one take the same room and nothing jumps while they load.
import type { CatalogExercise } from '../../api/client'
import { cx } from '../../lib/cx'
import { thumbnail } from './catalog'

const SIZES = {
  // In the results and in the editor: big enough to tell one exercise from another.
  md: { className: 'h-18 w-24 rounded-lg', width: 96, height: 72 },
  // In a suggestion, next to its question.
  sm: { className: 'h-12 w-16 rounded-md', width: 64, height: 48 },
}

type Props = {
  /** The exercise, or none yet (the catalog is on its way): an empty frame of the same size. */
  exercise: CatalogExercise | undefined
  size?: keyof typeof SIZES
}

export function ExercisePicture({ exercise, size = 'md' }: Props) {
  const { className, width, height } = SIZES[size]
  const src = exercise ? thumbnail(exercise) : null
  const frame = cx('shrink-0 bg-line object-cover', className)
  if (!src) return <span className={cx('block', frame)} aria-hidden />
  // The name is always next to it: the picture is decoration for a screen reader.
  return (
    <img
      src={src}
      alt=""
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      className={frame}
    />
  )
}
