// The button that opens the guided workout of a routine (GuidedWorkout.tsx), on the routine's card,
// the list of routines and the home screen.
import { useState } from 'react'

import type { Routine } from '../../api/client'
import { useSession } from '../../app/session'
import { Button } from '../../ui/Button'
import { deviceStorage, loadSession } from './guided'

/** "Empezar" a routine, or "Seguir" one left half done on this device. */
export function StartButton({
  routine,
  onStart,
  className,
}: {
  routine: Routine
  onStart: (routine: Routine) => void
  className?: string
}) {
  const { user } = useSession()
  const [now] = useState(() => Date.now())
  if ((routine.exercises ?? []).length === 0) return null
  const kept = loadSession(deviceStorage(), user.id, routine.id, now)
  return (
    <Button className={className} onClick={() => onStart(routine)}>
      {kept ? 'Seguir' : 'Empezar'}
    </Button>
  )
}
