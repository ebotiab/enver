// A note cut to two lines, with «más» to read it whole and «menos» to fold it again. A note that
// fits in two lines offers neither.
import { useLayoutEffect, useRef, useState } from 'react'

import { cx } from '../../lib/cx'

export function ClampedText({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)

  useLayoutEffect(() => {
    const element = ref.current
    if (!element || open) return
    const measure = () => setLong(element.scrollHeight > element.clientHeight + 1)
    measure()
    // The width, and so the lines a text takes, changes with the window.
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [open, text])

  return (
    <div className={cx('grid min-w-0 grid-cols-[minmax(0,1fr)] justify-items-start', className)}>
      <p
        ref={ref}
        className={cx(
          'w-full whitespace-pre-line [overflow-wrap:anywhere]',
          !open && 'line-clamp-2',
        )}
      >
        {text}
      </p>
      {(long || open) && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((shown) => !shown)}
          className="-my-1 min-h-10 min-w-10 px-1 text-left font-medium text-accent"
        >
          {open ? 'menos' : 'más'}
        </button>
      )}
    </div>
  )
}
