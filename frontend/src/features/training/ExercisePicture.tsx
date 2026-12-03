// The picture of an exercise of the catalog, in the one frame every list uses: 4:3, so a tall
// picture and a wide one take the same room and nothing jumps while they load. A wide picture
// (most: 3:2) covers the frame; a tall one (2:3, 70 of the catalog's) is shown whole, over a
// blurred copy of itself, because covering would leave a torso without head or feet.
import { useState } from 'react'

import type { CatalogExercise } from '../../api/client'
import { cx } from '../../lib/cx'
import { thumbnail } from './catalog'

const SIZES = {
  // In the results and in the editor: big enough to tell one exercise from another.
  md: { className: 'h-18 w-24 rounded-lg', width: 96, height: 72 },
  // In a suggestion, next to its question.
  sm: { className: 'h-12 w-16 rounded-md', width: 64, height: 48 },
  // The whole width of where it is (an exercise's own page): still 4:3.
  lg: { className: 'aspect-[4/3] w-full rounded-xl', width: 680, height: 510 },
}

type Props = {
  /** The exercise, or none yet (the catalog is on its way): an empty frame of the same size. */
  exercise: CatalogExercise | undefined
  size?: keyof typeof SIZES
}

export function ExercisePicture({ exercise, size = 'md' }: Props) {
  const { className, width, height } = SIZES[size]
  const src = exercise ? thumbnail(exercise) : null
  // Which way a picture stands is only known once it has loaded.
  const [tall, setTall] = useState<string | null>(null)
  const frame = cx('relative block shrink-0 overflow-hidden bg-line', className)
  if (!src) return <span className={frame} aria-hidden />
  const isTall = tall === src
  const picture = 'absolute inset-0 size-full'
  // The name is always next to it: the picture is decoration for a screen reader.
  return (
    <span className={frame}>
      {isTall && (
        <img
          src={src}
          alt=""
          aria-hidden
          className={cx(picture, 'scale-125 object-cover opacity-70 blur-md')}
        />
      )}
      <img
        src={src}
        alt=""
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        ref={(element) => {
          // Already loaded (from the cache) before React listened for it.
          if (element?.complete && element.naturalHeight > element.naturalWidth) setTall(src)
        }}
        onLoad={(event) => {
          const { naturalHeight, naturalWidth } = event.currentTarget
          setTall(naturalHeight > naturalWidth ? src : null)
        }}
        className={cx(picture, isTall ? 'object-contain' : 'object-cover')}
      />
    </span>
  )
}
