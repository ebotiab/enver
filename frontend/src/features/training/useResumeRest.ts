// The app opened (or reloaded) in the middle of a rest goes straight back to the guided workout,
// as when the person comes back from the iPhone's timer (resume.ts has the rules). Decided once,
// when the app opens: moving between screens never pulls the person back.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { useSession } from '../../app/session'
import { deviceStorage } from './guided'
import { restToResume } from './resume'

/** Where the workout of a running rest is; Deporte opens it from the URL (TrainingPage.tsx). */
function workoutPath(routineId: number): string {
  return `/deporte?entreno=${routineId}`
}

/**
 * True while the app is on its way back to a workout: render nothing meanwhile, so that no other
 * screen shows for a moment first.
 */
export function useResumeRest(): boolean {
  const { user } = useSession()
  const location = useLocation()
  const navigate = useNavigate()
  const [target] = useState(() => {
    const routineId = restToResume(deviceStorage(), user.id, Date.now())
    return routineId === null ? null : workoutPath(routineId)
  })
  // Only once: once there, the person goes wherever they like, «Salir» included.
  const [arrived, setArrived] = useState(false)
  const there = location.pathname + location.search === target
  if (there && !arrived) setArrived(true)
  const going = target !== null && !arrived && !there
  // Nothing shows meanwhile. Not a layout effect: the router listens to the address from its own,
  // which runs after this one.
  useEffect(() => {
    if (going && target) void navigate(target, { replace: true })
  }, [going, target, navigate])
  return going
}
