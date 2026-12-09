// Deporte: the plan of the week, the log of what was done, the routines, the guidelines to keep
// in view and the body's numbers.
import { CalendarDays, History, ListChecks, PersonStanding, Pin } from 'lucide-react'

import { PageHeader } from '../../ui/Page'
import { Tabs } from '../../ui/Tabs'
import { useView } from '../../ui/useView'
import { BodyView } from './BodyView'
import { GuidedWorkout } from './GuidedWorkout'
import { GuidelinesView } from './GuidelinesView'
import { LogView } from './LogView'
import { RoutinesView } from './RoutinesView'
import { useGuided } from './useGuided'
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
  const { routine: guided, guide, close, opening } = useGuided()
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
      {guided && <GuidedWorkout key={guided.id} routine={guided} onClose={close} />}
    </>
  )
}
