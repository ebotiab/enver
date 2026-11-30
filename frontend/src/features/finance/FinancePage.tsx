// Dinero: the month's spending against its budgets, the net worth account by account, and the
// budget itself. Each tab lives in its own file.
import { PageHeader } from '../../ui/Page'
import { Tabs } from '../../ui/Tabs'
import { useView } from '../../ui/useView'
import { BudgetView } from './BudgetView'
import { MonthView } from './MonthView'
import { WorthView } from './WorthView'

const VIEWS = ['mes', 'patrimonio', 'presupuesto'] as const
const VIEW_OPTIONS = [
  { value: 'mes', label: 'Mes' },
  { value: 'patrimonio', label: 'Patrimonio' },
  { value: 'presupuesto', label: 'Presupuesto' },
] as const

export function FinancePage() {
  const [view, setView] = useView(VIEWS)
  return (
    <>
      <PageHeader title="Dinero" />
      <Tabs label="Vistas del dinero" value={view} onChange={setView} options={VIEW_OPTIONS} />
      <div className="pt-5">
        {view === 'mes' && <MonthView />}
        {view === 'patrimonio' && <WorthView />}
        {view === 'presupuesto' && <BudgetView />}
      </div>
    </>
  )
}
