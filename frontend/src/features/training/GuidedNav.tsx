// The buttons at the bottom of the guided workout, under the thumb: back, the big one (tick the
// next set, or go on when the exercise is done) and forward.
import { ChevronLeft, ChevronRight, Flag } from 'lucide-react'

import { Button } from '../../ui/Button'

type Props = {
  /** The exercise on screen is the routine's first: there is nothing to go back to. */
  first: boolean
  /** It is the last one: forward finishes the workout. */
  last: boolean
  /** The set the big button ticks; null when every set of the exercise is done. */
  next: number | null
  onBack: () => void
  onTick: (number: number) => void
  onForward: () => void
  /** Something above is the main action (starting a set that is a time): the big button steps back. */
  secondary?: boolean
}

export function GuidedNav({ first, last, next, onBack, onTick, onForward, secondary }: Props) {
  const forward = last ? 'Terminar' : 'Siguiente'
  return (
    <nav className="flex gap-3" aria-label="Ejercicios">
      <Button
        variant="outline"
        aria-label="Anterior"
        title="Anterior"
        className="min-h-14 w-14 shrink-0 px-0"
        disabled={first}
        onClick={onBack}
      >
        <ChevronLeft className="size-7" aria-hidden />
      </Button>
      {next !== null ? (
        <Button
          variant={secondary ? 'outline' : 'primary'}
          className="min-h-14 flex-1 text-xl"
          onClick={() => onTick(next)}
        >
          Marcar serie {next}
        </Button>
      ) : (
        // The exercise is done: what comes next is the big button.
        <Button className="min-h-14 flex-1 text-xl" onClick={onForward}>
          {forward}
          {!last && <ChevronRight className="size-6" aria-hidden />}
        </Button>
      )}
      {next !== null && (
        <Button
          variant="outline"
          aria-label={forward}
          title={forward}
          className="min-h-14 w-14 shrink-0 px-0"
          onClick={onForward}
        >
          {last ? (
            <Flag className="size-6" aria-hidden />
          ) : (
            <ChevronRight className="size-7" aria-hidden />
          )}
        </Button>
      )}
    </nav>
  )
}
