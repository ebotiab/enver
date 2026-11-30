// Comida: the week's menu, what to buy for it, what is at home, and the recipes.
import { Tabs } from '../../ui/Tabs'
import { PageHeader } from '../../ui/Page'
import { useView } from '../../ui/useView'
import { MenuTab } from './MenuTab'
import { PantryTab } from './PantryTab'
import { RecipesTab } from './RecipesTab'
import { ShoppingTab } from './ShoppingTab'
import { useWeek } from './useWeek'

const VIEWS = ['menu', 'compra', 'despensa', 'recetas'] as const
const VIEW_OPTIONS = [
  { value: 'menu', label: 'Menú' },
  { value: 'compra', label: 'Compra' },
  { value: 'despensa', label: 'Despensa' },
  { value: 'recetas', label: 'Recetas' },
] as const

export function MealsPage() {
  const [view, setView] = useView(VIEWS)
  // One week for the menu and the shopping list: what you plan is what you shop for.
  const week = useWeek()
  return (
    <>
      <PageHeader title="Comida" />
      <Tabs label="Vistas de la comida" value={view} onChange={setView} options={VIEW_OPTIONS} />
      <div className="pt-5">
        {view === 'menu' && <MenuTab week={week} />}
        {view === 'compra' && <ShoppingTab week={week} onOpenMenu={() => setView('menu')} />}
        {view === 'despensa' && <PantryTab />}
        {view === 'recetas' && <RecipesTab />}
      </div>
    </>
  )
}
