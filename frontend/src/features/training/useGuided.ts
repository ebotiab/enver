// The routine being done in a guided workout, kept in the URL (`?entreno=<id>`) so that a reload
// comes back to it (TrainingPage.tsx opens GuidedWorkout.tsx for it).
//
// While that routine loads, the screen can show the workout's own paper, so that the page behind
// does not show for a moment first (the app opened in a rest: useResumeRest.ts). Only for a moment
// and only while nothing failed: a routine that does not load leaves the page, its error and the
// navigation, never a blank screen. An address whose routine no longer exists drops it.
import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'

import { $api, type Routine } from '../../api/client'
import { useSession } from '../../app/session'
import { deviceStorage } from './guided'
import { forgetRest } from './resume'

/** The longest the paper covers the screen while the routine loads; then the page shows. */
const COVER_MS = 600

/** Where «Salir» goes when the app brought the person to the workout from another address. */
export type GuidedState = { from?: string } | null

export function useGuided() {
  const { user } = useSession()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const routines = $api.useQuery('get', '/api/routines')
  const id = Number(params.get('entreno'))
  const routine = routines.data?.find((candidate) => candidate.id === id)
  const from = (location.state as GuidedState)?.from

  const guide = (next: Routine | null) => {
    setParams(
      (current) => {
        const updated = new URLSearchParams(current)
        if (next) updated.set('entreno', String(next.id))
        else updated.delete('entreno')
        return updated
      },
      { replace: true },
    )
  }
  /** Leave the workout: back to the page the person was going to, or this one without it. */
  const close = () => {
    if (from) void navigate(from, { replace: true })
    else guide(null)
  }

  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), COVER_MS)
    return () => window.clearTimeout(timer)
  }, [])
  const opening = id > 0 && routines.isPending && routines.errorUpdateCount === 0 && !waited

  // A routine deleted (on another device, or by an agent): nothing to open, and its rest no
  // longer brings the person back.
  const missing = id > 0 && routines.isSuccess && !routine
  useEffect(() => {
    if (!missing) return
    forgetRest(deviceStorage(), user.id, id, Date.now())
    if (from) void navigate(from, { replace: true })
    else
      setParams(
        (current) => {
          const updated = new URLSearchParams(current)
          updated.delete('entreno')
          return updated
        },
        { replace: true },
      )
  }, [missing, id, user.id, from, navigate, setParams])

  return { routine, guide, close, opening }
}
