// Deporte: the plan of the week, the log of what was done, the routines, the guidelines to keep
// in view and the body's numbers.
import { CalendarDays, History, ListChecks, PersonStanding, Pin } from 'lucide-react'
import { useSearchParams } from 'react-router'

import { $api, type Routine } from '../../api/client'
import { PageHeader } from '../../ui/Page'
import { Tabs } from '../../ui/Tabs'
import { useView } from '../../ui/useView'
import { BodyView } from './BodyView'
import { GuidedWorkout } from './GuidedWorkout'
import { GuidelinesView } from './GuidelinesView'
import { LogView } from './LogView'
import { RoutinesView } from './RoutinesView'
import { WeekView } from './WeekView'

// The home screen links to `?v=cuerpo`: keep these names.
const VIEWS = ['semana', 'registro', 'rutinas', 'indicaciones', 'cuerpo'] as const
const VIEW_OPTIONS = [
  { value: 'semana', label: 'Semana', icon: CalendarDays },
  { value: 'registro', label: 'Registro', icon: History },
  { value: 'rutinas', label: 'Rutinas', icon: ListChecks },
  { value: 'indicaciones', label: 'Indicaciones', icon: Pin },
  { value: 'cuerpo', label: 'Cuerpo', icon: PersonStanding },
] as const

export function TrainingPage() {
  const [view, setView] = useView(VIEWS)
  const [guided, guide, opening] = useGuided()
  // The workout's own paper while its routine loads: the page behind never shows first.
  if (opening) return <div aria-hidden className="fixed inset-0 z-30 bg-paper" />
  return (
    <>
      <PageHeader title="Deporte" />
      <Tabs label="Vistas de deporte" value={view} onChange={setView} options={VIEW_OPTIONS} />
      <div className="pt-2">
        {view === 'semana' && <WeekView onPlan={() => setView('rutinas')} onStart={guide} />}
        {view === 'registro' && <LogView />}
        {view === 'rutinas' && <RoutinesView onStart={guide} />}
        {view === 'indicaciones' && <GuidelinesView />}
        {view === 'cuerpo' && <BodyView />}
      </div>
      {guided && <GuidedWorkout key={guided.id} routine={guided} onClose={() => guide(null)} />}
    </>
  )
}

/**
 * The routine being done in a guided workout, kept in the URL (`?entreno=<id>`) so that a reload
 * comes back to it. The third value is true while that routine is still loading.
 */
function useGuided(): [Routine | undefined, (routine: Routine | null) => void, boolean] {
  const [params, setParams] = useSearchParams()
  const routines = $api.useQuery('get', '/api/routines')
  const id = Number(params.get('entreno'))
  const routine = routines.data?.find((candidate) => candidate.id === id)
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
  return [routine, guide, id > 0 && routines.isPending]
}
