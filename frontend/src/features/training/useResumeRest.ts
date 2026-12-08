// The app opened (or reloaded) in the middle of a rest goes straight back to the guided workout,
// as when the person comes back from the iPhone's timer (resume.ts has the rules). Decided once,
// when the app opens: moving between screens never pulls the person back. An address that already
// asks for a workout is left alone; Deporte keeps its tab; and from another page, «Salir» goes back
// to it (useGuided.ts).
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, type Location } from 'react-router'

import { useSession } from '../../app/session'
import { deviceStorage } from './guided'
import { restToResume } from './resume'
import type { GuidedState } from './useGuided'

/** Where the workout of a running rest opens from `location`, and where «Salir» goes from it. */
function workoutFrom(location: Location, routineId: number) {
  const inTraining = location.pathname === '/deporte'
  const params = new URLSearchParams(inTraining ? location.search : '')
  params.set('entreno', String(routineId))
  const state: GuidedState = inTraining ? null : { from: location.pathname + location.search }
  return { to: `/deporte?${params}`, state }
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
    if (new URLSearchParams(location.search).has('entreno')) return null
    const routineId = restToResume(deviceStorage(), user.id, Date.now())
    return routineId === null ? null : workoutFrom(location, routineId)
  })
  // Only once: once there, the person goes wherever they like, «Salir» included.
  const [arrived, setArrived] = useState(false)
  const there = location.pathname + location.search === target?.to
  if (there && !arrived) setArrived(true)
  const going = target !== null && !arrived && !there
  // Nothing shows meanwhile. Not a layout effect: the router listens to the address from its own,
  // which runs after this one.
  useEffect(() => {
    if (going && target) void navigate(target.to, { replace: true, state: target.state })
  }, [going, target, navigate])
  return going
}
