// Recetas: what you know how to cook. The menu is planned with them.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Recipe } from '../../api/client'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { RecipeForm } from './RecipeForm'
import { matchesSearch, mealTypesLabel } from './recipes'

export function RecipesTab() {
  const recipes = $api.useQuery('get', '/api/recipes')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Recipe | 'new' | null>(null)

  if (recipes.isPending) return <Loading />
  if (recipes.isLoadingError) return <LoadError retry={() => void recipes.refetch()} />
  const found = recipes.data.filter((recipe) => matchesSearch(recipe.name, search))

  return (
    <>
      {recipes.data.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Nueva receta</Button>}>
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
            <Button onClick={() => setEditing('new')}>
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
                    onClick={() => setEditing(recipe)}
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
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nueva receta' : 'Editar receta'}
      >
        {editing && (
          <RecipeForm
            recipe={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}
