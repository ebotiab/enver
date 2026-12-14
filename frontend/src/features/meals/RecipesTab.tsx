// Recetas: what you know how to cook. The menu is planned with them. The list is narrowed by
// what is typed (a name or an ingredient), a meal of the day and «Rápidas» (`recipes.ts`).
import { Clock, Plus } from 'lucide-react'
import { useState } from 'react'

import { $api } from '../../api/client'
import { cx } from '../../lib/cx'
import { useProfile } from '../../app/session'
import { Button } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { RecipeForm } from './RecipeForm'
import {
  findRecipes,
  isFiltering,
  mealTypesLabel,
  NO_FILTERS,
  QUICK_MINUTES,
  recipeFacts,
  type RecipeFilters,
} from './recipes'
import { RecipeView } from './RecipeView'
import { SLOT_LABELS, slotAccent, SLOTS } from './slots'

const FILTER =
  'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors'
const FILTER_OFF = 'border-line bg-surface text-ink-soft hover:border-ink-faint'
const FILTER_ON = 'border-accent bg-accent-soft text-accent'

export function RecipesTab() {
  const recipes = $api.useQuery('get', '/api/recipes')
  const [filters, setFilters] = useState<RecipeFilters>(NO_FILTERS)
  const [adding, setAdding] = useState(false)
  // The recipe being read, by its id: what is shown is always what the list has now.
  const [reading, setReading] = useState<number | null>(null)
  // Read for one person: it opens with their serving, from Ajustes, like a new meal of the menu.
  const portion = useProfile().data?.portion_factor ?? 1

  if (recipes.isPending) return <Loading />
  if (recipes.isLoadingError) return <LoadError retry={() => void recipes.refetch()} />
  const shown = recipes.data.find((recipe) => recipe.id === reading)
  const found = findRecipes(recipes.data, filters)

  return (
    <>
      {recipes.data.length === 0 ? (
        <Empty action={<Button onClick={() => setAdding(true)}>Nueva receta</Button>}>
          Todavía no tienes recetas. Con ellas, el menú calcula la lista de la compra.
        </Empty>
      ) : (
        <>
          <div className="mb-3 flex gap-2">
            <input
              type="search"
              aria-label="Buscar receta"
              placeholder="Nombre o ingrediente…"
              value={filters.search}
              onChange={(event) => setFilters({ ...filters, search: event.target.value })}
              className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent"
            />
            {/* Short on a phone, so that the search beside it has room for what it says. */}
            <Button aria-label="Nueva receta" onClick={() => setAdding(true)}>
              <Plus className="size-5" aria-hidden />
              <span className="sm:hidden">Nueva</span>
              <span className="hidden sm:inline">Nueva receta</span>
            </Button>
          </div>
          <fieldset aria-label="Filtrar recetas" className="mb-4 flex min-w-0 flex-wrap gap-1.5">
            {SLOTS.map((slot) => {
              const on = filters.type === slot
              return (
                // Each meal of the day in its colour, always with its name.
                <button
                  key={slot}
                  type="button"
                  aria-pressed={on}
                  style={slotAccent(slot)}
                  onClick={() => setFilters({ ...filters, type: on ? null : slot })}
                  className={cx(FILTER, on ? FILTER_ON : FILTER_OFF)}
                >
                  {SLOT_LABELS[slot]}
                </button>
              )
            })}
            <button
              type="button"
              aria-pressed={filters.quick}
              title={`Hasta ${QUICK_MINUTES} minutos`}
              onClick={() => setFilters({ ...filters, quick: !filters.quick })}
              className={cx(FILTER, filters.quick ? FILTER_ON : FILTER_OFF)}
            >
              <Clock className="size-4" aria-hidden />
              Rápidas
            </button>
          </fieldset>
          {isFiltering(filters) && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <output className="text-ink-soft">
                {found.length === 0
                  ? 'Ninguna receta coincide con lo que buscas.'
                  : `${found.length} de ${recipes.data.length} recetas`}
              </output>
              <Button variant="outline" size="sm" onClick={() => setFilters(NO_FILTERS)}>
                Quitar filtros
              </Button>
            </div>
          )}
          {found.length > 0 && (
            <Panel className="divide-y divide-line">
              {found.map(({ recipe, ingredient }) => {
                const types = mealTypesLabel(recipe.meal_types ?? [])
                return (
                  <button
                    key={recipe.id}
                    type="button"
                    data-recipe={recipe.name}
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
                      <span className="block text-sm text-ink-faint">{recipeFacts(recipe)}</span>
                      {/* Found by what it is made of, not by its name: say which, or it puzzles. */}
                      {ingredient && (
                        <span className="mt-0.5 block text-sm font-medium text-accent">
                          Lleva {ingredient.toLowerCase()}
                        </span>
                      )}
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
