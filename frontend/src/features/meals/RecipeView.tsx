import type { Recipe } from '../../api/client'
import { formatNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { FormActions } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { formatAmount } from './amounts'
import { stepsOf } from './recipes'

type Props = {
  recipe: Recipe
  /** How many servings are being cooked: the recipe's quantities are for one. */
  servings: number
  onBack: () => void
}

/** A recipe to cook from, not to edit: the amounts for these servings and the steps in order. */
export function RecipeView({ recipe, servings, onBack }: Props) {
  const ingredients = recipe.ingredients ?? []
  const steps = stepsOf(recipe.steps)
  const forWhom = `Para ${formatNumber(servings)} ${servings === 1 ? 'ración' : 'raciones'}`

  return (
    <div className="grid gap-5">
      <p className="text-ink-soft">
        {recipe.minutes ? `${forWhom}, ${recipe.minutes} min` : forWhom}
      </p>
      <section>
        <h3 className="mb-2 font-semibold">Ingredientes</h3>
        {ingredients.length === 0 ? (
          <p className="text-ink-soft">Esta receta no tiene ingredientes apuntados.</p>
        ) : (
          <Panel>
            <ul className="divide-y divide-line">
              {ingredients.map((ingredient, index) => (
                // Nothing else identifies an ingredient: the same name can appear twice.
                // oxlint-disable-next-line react/no-array-index-key
                <li key={index} className="flex justify-between gap-3 px-4 py-2.5">
                  <span>{ingredient.name}</span>
                  <span className="whitespace-nowrap text-ink-soft">
                    {ingredient.quantity == null
                      ? 'al gusto'
                      : formatAmount(ingredient.quantity * servings, ingredient.unit)}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">Pasos</h3>
        {steps.length === 0 ? (
          <p className="text-ink-soft">Esta receta no tiene pasos apuntados.</p>
        ) : (
          // Numbered: the steps are done in this order.
          <ol className="grid list-decimal gap-2 pl-6 marker:font-semibold marker:text-accent">
            {steps.map((step, index) => (
              // oxlint-disable-next-line react/no-array-index-key -- steps have no identity but their place
              <li key={index} className="pl-1">
                {step}
              </li>
            ))}
          </ol>
        )}
      </section>
      {recipe.notes && <p className="whitespace-pre-line text-ink-soft">{recipe.notes}</p>}
      <FormActions>
        <Button variant="outline" onClick={onBack}>
          Volver
        </Button>
      </FormActions>
    </div>
  )
}
