// Dinero: the month's spending against its budgets, the year planned against real, the net
// worth account by account, the budget itself and, with the shared-expenses module on, the
// flat's list. Each tab lives in its own file.
import { useProfile } from '../../app/session'
import { Loading, PageHeader } from '../../ui/Page'
import { Tabs } from '../../ui/Tabs'
import { useView } from '../../ui/useView'
import { BudgetView } from './BudgetView'
import { FlatView } from './FlatView'
import { MonthView } from './MonthView'
import { WorthView } from './WorthView'
import { YearView } from './YearView'

const VIEW_OPTIONS = [
  { value: 'mes', label: 'Mes' },
  { value: 'anual', label: 'Año' },
  { value: 'patrimonio', label: 'Patrimonio' },
  { value: 'presupuesto', label: 'Presupuesto' },
  { value: 'piso', label: 'Piso' },
] as const

type View = (typeof VIEW_OPTIONS)[number]['value']

export function FinancePage() {
  // Piso belongs to the shared-expenses module: off, the tab does not exist (not even by URL).
  // Until the profile says, no tab is chosen, so `?v=piso` never opens Mes first.
  const profile = useProfile()
  const sharing = profile.data?.shared_expenses ?? false
  const options = VIEW_OPTIONS.filter((option) => sharing || option.value !== 'piso')
  const [view, setView] = useView<View>(options.map((option) => option.value))
  return (
    <>
      <PageHeader title="Dinero" />
      {profile.isPending ? <Loading /> : <Views view={view} setView={setView} options={options} />}
    </>
  )
}

function Views({
  view,
  setView,
  options,
}: {
  view: View
  setView: (view: View) => void
  options: readonly { value: View; label: string }[]
}) {
  return (
    <>
      <Tabs label="Vistas del dinero" value={view} onChange={setView} options={options} />
      <div className="pt-5">
        {view === 'mes' && <MonthView />}
        {view === 'anual' && <YearView />}
        {view === 'patrimonio' && <WorthView />}
        {view === 'presupuesto' && <BudgetView />}
        {view === 'piso' && <FlatView />}
      </div>
    </>
  )
}
