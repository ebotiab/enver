// Recetas: what you know how to cook. The menu is planned with them.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api } from '../../api/client'
import { useProfile } from '../../app/session'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { RecipeForm } from './RecipeForm'
import { matchesSearch, mealTypesLabel } from './recipes'
import { RecipeView } from './RecipeView'

export function RecipesTab() {
  const recipes = $api.useQuery('get', '/api/recipes')
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)
  // The recipe being read, by its id: what is shown is always what the list has now.
  const [reading, setReading] = useState<number | null>(null)
  // Read for one person: it opens with their serving, from Ajustes, like a new meal of the menu.
  const portion = useProfile().data?.portion_factor ?? 1

  if (recipes.isPending) return <Loading />
  if (recipes.isLoadingError) return <LoadError retry={() => void recipes.refetch()} />
  const shown = recipes.data.find((recipe) => recipe.id === reading)
  const found = recipes.data.filter((recipe) => matchesSearch(recipe.name, search))

  return (
    <>
      {recipes.data.length === 0 ? (
        <Empty action={<Button onClick={() => setAdding(true)}>Nueva receta</Button>}>
          Todavía no tienes recetas. Con ellas, el menú calcula la lista de la compra.
        </Empty>
      ) : (
        <>
          <div className="mb-4 flex gap-2">
            <input
              type="search"
              aria-label="Buscar receta"
              placeholder="Buscar receta…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent"
            />
            <Button onClick={() => setAdding(true)}>
              <Plus className="size-5" aria-hidden />
              Nueva receta
            </Button>
          </div>
          {found.length === 0 ? (
            <p className="text-ink-soft">No hay recetas con ese nombre.</p>
          ) : (
            <Panel className="divide-y divide-line">
              {found.map((recipe) => {
                const types = mealTypesLabel(recipe.meal_types ?? [])
                return (
                  <button
                    key={recipe.id}
                    type="button"
                    onClick={() => setReading(recipe.id)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
                  >
                    <FoodEmoji
                      emoji={recipeEmoji(recipe)}
                      className="size-11 rounded-xl bg-accent-soft text-2xl"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{recipe.name}</span>
                      {types && <span className="block text-sm text-ink-soft">{types}</span>}
                    </span>
                    {recipe.minutes != null && (
                      <span className="whitespace-nowrap text-ink-soft">{recipe.minutes} min</span>
                    )}
                  </button>
                )
              })}
            </Panel>
          )}
        </>
      )}
      <Sheet open={adding} onClose={() => setAdding(false)} title="Nueva receta">
        <RecipeForm onDone={() => setAdding(false)} />
      </Sheet>
      {/* A recipe deleted from its own view is no longer in the list: the view closes with it. */}
      <Sheet open={shown !== undefined} onClose={() => setReading(null)} title={shown?.name ?? ''}>
        {shown && (
          <RecipeView
            key={shown.id}
            recipe={shown}
            servings={portion}
            onDone={() => setReading(null)}
          />
        )}
      </Sheet>
    </>
  )
}
