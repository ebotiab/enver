// Deporte: the plan of the week, the log of what was done, the routines and the body's numbers.
import { PageHeader } from '../../ui/Page'
import { Tabs } from '../../ui/Tabs'
import { useView } from '../../ui/useView'
import { BodyView } from './BodyView'
import { LogView } from './LogView'
import { RoutinesView } from './RoutinesView'
import { WeekView } from './WeekView'

// The home screen links to `?v=cuerpo`: keep these names.
const VIEWS = ['semana', 'registro', 'rutinas', 'cuerpo'] as const
const VIEW_OPTIONS = [
  { value: 'semana', label: 'Semana' },
  { value: 'registro', label: 'Registro' },
  { value: 'rutinas', label: 'Rutinas' },
  { value: 'cuerpo', label: 'Cuerpo' },
] as const

export function TrainingPage() {
  const [view, setView] = useView(VIEWS)
  return (
    <>
      <PageHeader title="Deporte" />
      <Tabs label="Vistas de deporte" value={view} onChange={setView} options={VIEW_OPTIONS} />
      <div className="pt-5">
        {view === 'semana' && <WeekView onPlan={() => setView('rutinas')} />}
        {view === 'registro' && <LogView />}
        {view === 'rutinas' && <RoutinesView />}
        {view === 'cuerpo' && <BodyView />}
      </div>
    </>
  )
}
