// A form or detail that opens over the screen: from the bottom on a phone, centred on wider
// screens. A native <dialog>, so focus stays inside, Escape closes it and the page behind is inert.
// A sheet can open from inside another (a picker over a form): closing it closes only itself.
import { X } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'

import { cx } from '../lib/cx'
import { IconButton } from './Button'

type Props = {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /**
   * As tall as it can be whatever it holds (the whole screen of a phone): for a search, whose
   * results come and go and whose field must stay at the top, above a phone's keyboard, rather
   * than sink with a short list.
   */
  tall?: boolean
}

export function Sheet({ open, onClose, title, children, tall = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    // Escape reaches the dialog itself; a click on the backdrop lands on the dialog element.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // A sheet opened from inside this one reports its own closing up the tree: not this one's.
      onClose={(event) => {
        if (event.target === ref.current) onClose()
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose()
      }}
      className={cx(
        'fixed inset-0 mx-auto mt-auto mb-0 w-full max-w-none overflow-y-auto bg-surface p-0 sm:my-auto sm:max-w-lg sm:rounded-3xl',
        tall ? 'h-dvh max-h-dvh sm:h-[80dvh] sm:max-h-[92dvh]' : 'max-h-[92dvh] rounded-t-3xl',
      )}
    >
      {/* The content only exists while open, so a form starts fresh every time. */}
      {open && (
        <div className={cx('animate-sheet px-5 pb-6 sm:px-6', tall ? 'pt-3' : 'pt-4')}>
          <div className={cx('flex items-center justify-between gap-3', tall ? 'mb-2' : 'mb-4')}>
            <h2 id={titleId} className="text-xl font-semibold tracking-tight">
              {title}
            </h2>
            <IconButton label="Cerrar" onClick={onClose} className="-mr-2">
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          {children}
        </div>
      )}
    </dialog>
  )
}
