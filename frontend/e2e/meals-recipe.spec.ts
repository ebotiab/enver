// Reading a recipe (issue 163, part 2): tapping one opens it to read, with blocks that fold, the
// amounts for the servings chosen and a way to cook it without it being in the menu.
import { expect, test, type Page } from '@playwright/test'

import { mockApi, profile, TODAY } from './api.ts'

const stew = {
  id: 2,
  name: 'Lentejas con verduras',
  emoji: '',
  meal_types: ['lunch', 'dinner'],
  minutes: 40,
  steps: 'Sofreír la verdura\nCocer las lentejas 20 minutos\nServir',
  notes: 'Mejor de un día para otro.',
  ingredients: [
    { name: 'Lentejas', quantity: 90, unit: 'g' },
    { name: 'Zanahoria', quantity: 0.5, unit: '' },
    { name: 'Sal', quantity: null, unit: '' },
  ],
  stretch: [{ name: 'Arroz', quantity: 40, unit: 'g' }],
}

// Only a name: nothing to fold, nothing to say about it.
const bare = {
  id: 3,
  name: 'Plato sorpresa',
  emoji: '',
  meal_types: [],
  minutes: null,
  steps: '',
  notes: '',
  ingredients: [],
  stretch: [],
}

const planned = {
  id: 1,
  day: TODAY,
  slot: 'lunch',
  recipe_id: 2,
  recipe_name: stew.name,
  title: '',
  servings: 2,
  note: '',
  prepared: false,
}

async function openRecipe(page: Page, name = stew.name) {
  await page.goto('/comida?v=recetas')
  await page.getByRole('button', { name: new RegExp(name) }).click()
  return page.getByRole('dialog', { name })
}

/** The recipe open and whole: its blocks, not the summary it starts with. */
async function openDetail(page: Page, name = stew.name) {
  const view = await openRecipe(page, name)
  await view.getByRole('button', { name: 'Detalle' }).click()
  return view
}

// The summary and the detail both hold the recipe: `.locator('visible=true')` is the one on screen.
const fold = (view: ReturnType<Page['getByRole']>, title: string) =>
  view.getByRole('button', { name: new RegExp(`^${title}`) })

test('tapping a recipe opens it to read: its drawing, minutes, meals and servings', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/recipes': [stew, bare] })
  const view = await openRecipe(page)
  // The form is one tap further.
  await expect(page.getByRole('dialog', { name: 'Editar receta' })).toHaveCount(0)
  await expect(view.getByRole('list', { name: 'Para qué es' }).getByRole('listitem')).toHaveText([
    '40 min',
    'Comida',
    'Cena',
  ])
  await expect(view.getByRole('group', { name: 'Raciones' })).toContainText('1 ración')
  // The drawing, large: the one picked from the name.
  const drawing = view.locator('[data-emoji]').first()
  await expect(drawing).toHaveAttribute('data-emoji', '🍲')
  expect((await drawing.boundingBox())?.height).toBeGreaterThanOrEqual(72)
})

test('"Editar" opens the form of always, and what it saves is what the view shows', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew] })
  const view = await openRecipe(page)
  await view.getByRole('button', { name: 'Editar' }).click()
  const form = page.getByRole('dialog', { name: 'Editar receta' })
  await expect(form.getByLabel('Nombre')).toHaveValue(stew.name)
  await form.getByRole('spinbutton', { name: /Minutos/ }).fill('55')
  api.answer('GET /api/recipes', [{ ...stew, minutes: 55 }])
  await form.getByRole('button', { name: 'Guardar' }).click()
  await expect(form).toBeHidden()
  expect(api.sent('PUT /api/recipes/2')).toHaveLength(1)
  // Back in the view, which is still open, with the new minutes.
  await expect(view.getByText('55 min')).toBeVisible()
})

test('the blocks fold and unfold, and a block with nothing in it is not there', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/recipes': [stew, bare] })
  const view = await openDetail(page)
  // Ingredients and steps are open to start with; the rest waits folded.
  await expect(fold(view, 'Ingredientes')).toHaveAttribute('aria-expanded', 'true')
  await expect(fold(view, 'Pasos')).toHaveAttribute('aria-expanded', 'true')
  await expect(fold(view, 'Si se queda corta')).toHaveAttribute('aria-expanded', 'false')
  await expect(fold(view, 'Notas')).toHaveAttribute('aria-expanded', 'false')
  await expect(view.getByText('Mejor de un día para otro.')).toBeHidden()

  await fold(view, 'Notas').click()
  await expect(view.getByText('Mejor de un día para otro.')).toBeVisible()
  await fold(view, 'Ingredientes').click()
  await expect(view.getByText('Lentejas', { exact: true }).locator('visible=true')).toBeHidden()
  await fold(view, 'Ingredientes').click()
  await expect(view.getByText('Lentejas', { exact: true }).locator('visible=true')).toBeVisible()

  await fold(view, 'Si se queda corta').click()
  await expect(view.getByText('Por cada ración más, añade:')).toBeVisible()
  await expect(view.getByText('No hay en la despensa')).toBeVisible()

  await view.getByRole('button', { name: 'Cerrar' }).click()
  const empty = await openRecipe(page, bare.name)
  await expect(empty.getByRole('button', { name: 'Cocinar' })).toBeVisible()
  for (const title of ['Ingredientes', 'Pasos', 'Si se queda corta', 'Notas']) {
    await expect(fold(empty, title)).toHaveCount(0)
  }
  await expect(empty.getByText(/todavía no tiene ingredientes ni pasos/)).toBeVisible()
})

test('more or fewer servings recalculate the amounts and save nothing', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew] })
  const view = await openDetail(page)
  const rows = view.getByRole('list', { name: 'Ingredientes' }).getByRole('listitem')
  await expect(rows).toHaveText(['Lentejas90 g', 'Zanahoria0,5', 'Salal gusto'])
  await view.getByRole('button', { name: 'Más raciones' }).click()
  await view.getByRole('button', { name: 'Más raciones' }).click()
  await expect(view.getByRole('group', { name: 'Raciones' })).toContainText('3 raciones')
  await expect(rows).toHaveText(['Lentejas270 g', 'Zanahoria1,5', 'Salal gusto'])
  for (let times = 0; times < 3; times++) {
    await view.getByRole('button', { name: 'Menos raciones' }).click()
  }
  await expect(rows).toHaveText(['Lentejas45 g', 'Zanahoria0,25', 'Salal gusto'])
  await expect(view.getByRole('button', { name: 'Menos raciones' })).toBeDisabled()
  expect(api.sent('PUT /api/recipes/2')).toHaveLength(0)
  expect(api.sent('PUT /api/meals/*/*')).toHaveLength(0)
})

test('it opens with the person’s own serving', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/profile': { ...profile, portion_factor: 1.5 },
  })
  const view = await openRecipe(page)
  await expect(view.getByRole('group', { name: 'Raciones' })).toContainText('1,5 raciones')
  await expect(view.getByText('135 g').locator('visible=true')).toBeVisible()
})

test('the steps are numbered cards, and the minutes a step says stand out', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': [stew] })
  const view = await openDetail(page)
  const steps = view.getByRole('list', { name: 'Pasos' }).getByRole('listitem')
  await expect(steps).toHaveText([
    '1Sofreír la verdura',
    '2Cocer las lentejas 20 minutos',
    '3Servir',
  ])
  await expect(view.getByRole('strong')).toHaveText(['20 minutos'])
})

test('an ingredient can be ticked as already out, only while the recipe is open', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew] })
  const view = await openDetail(page)
  const lentils = view.getByLabel('Lentejas: ya lo tengo fuera')
  await lentils.check()
  await expect(lentils).toBeChecked()
  await expect(view.getByLabel('Sal: ya lo tengo fuera')).not.toBeChecked()
  // Changing the servings does not lose the tick.
  await view.getByRole('button', { name: 'Más raciones' }).click()
  await expect(lentils).toBeChecked()

  await view.getByRole('button', { name: 'Cerrar' }).click()
  const again = await openDetail(page)
  await expect(again.getByLabel('Lentejas: ya lo tengo fuera')).not.toBeChecked()
  expect(api.sent('PUT /api/recipes/2')).toHaveLength(0)
})

test('"Cocinar" follows the recipe step by step without a meal, and marks none', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [] })
  const view = await openRecipe(page)
  await view.getByRole('button', { name: 'Más raciones' }).click()
  await view.getByRole('button', { name: 'Cocinar' }).click()
  // For the servings chosen in the view.
  await expect(view.getByText('Para 2 raciones, 40 min')).toBeVisible()
  await expect(view.getByRole('listitem').first()).toHaveText('Lentejas180 g')
  await view.getByRole('button', { name: 'Siguiente' }).click()
  await expect(view.getByText('Paso 1 de 3')).toBeVisible()
  await view.getByRole('button', { name: 'Anterior' }).click()
  // Back to the view as it was left.
  await view.getByRole('button', { name: 'Volver' }).click()
  await expect(view.getByRole('group', { name: 'Raciones' })).toContainText('2 raciones')

  await view.getByRole('button', { name: 'Cocinar' }).click()
  for (let step = 0; step < 3; step++) {
    await view.getByRole('button', { name: 'Siguiente' }).click()
  }
  await expect(view.getByText('Paso 3 de 3')).toBeVisible()
  await view.getByRole('button', { name: 'Terminar' }).click()
  // The last step ends it: nothing about a prepared meal, nothing sent.
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByText('¿Marcar como preparada?')).toHaveCount(0)
  expect(api.sent('PUT /api/meals/*/*')).toHaveLength(0)
})

test('in the menu, a tap on a meal with a recipe opens the same view, next to changing the meal', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned] })
  await page.goto('/comida')
  // One tap: the recipe, not the form.
  await page
    .getByRole('button', { name: /^Comida.*Lentejas con verduras/ })
    .first()
    .click()
  const view = page.getByRole('dialog', { name: stew.name })
  const form = page.getByRole('dialog', { name: 'Comida del lunes' })
  // For the servings planned.
  await expect(view.getByRole('group', { name: 'Raciones' })).toContainText('2 raciones')
  await expect(view.getByText('180 g').locator('visible=true')).toBeVisible()
  await view.getByRole('button', { name: 'Detalle' }).click()
  await expect(fold(view, 'Pasos')).toHaveAttribute('aria-expanded', 'true')
  // The meal can still be changed from there, and the recipe seen again from its form.
  await view.getByRole('button', { name: 'Cambiar esta comida' }).click()
  await expect(form.getByRole('button', { name: /^Receta: Lentejas con verduras/ })).toBeVisible()
  await form.getByRole('button', { name: 'Ver receta' }).click()
  await expect(view.getByRole('button', { name: 'Cocinar' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(view).toBeHidden()

  // The form is one tap away too, beside the meal.
  await page.getByRole('button', { name: 'Cambiar comida' }).first().click()
  await expect(form.getByLabel('Raciones')).toHaveValue('2')

  // Cooked from there, it is this meal that is offered as prepared.
  await form.getByRole('button', { name: 'Ver receta' }).click()
  await view.getByRole('button', { name: 'Cocinar' }).click()
  for (let step = 0; step < 4; step++) {
    await view.getByRole('button', { name: /Siguiente|Terminar/ }).click()
  }
  await view.getByRole('button', { name: 'Marcar' }).click()
  await expect
    .poll(() => api.sent('PUT /api/meals/*/*'))
    .toEqual([{ recipe_id: 2, title: '', servings: 2, note: '', prepared: true }])
  // And the pantry is offered, as when it is cooked from the meal itself.
  await expect(page.getByRole('dialog', { name: '¿Descontar de la despensa?' })).toBeVisible()
})

test('a recipe deleted from its own view closes it, in the list and in the menu', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew, bare], 'GET /api/meals': [planned] })
  const view = await openRecipe(page)
  await view.getByRole('button', { name: 'Editar' }).click()
  const form = page.getByRole('dialog', { name: 'Editar receta' })
  api.answer('GET /api/recipes', [bare])
  await form.getByRole('button', { name: 'Eliminar' }).click()
  await form.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(form).toBeHidden()
  await expect(view).toBeHidden()
  expect(api.sent('DELETE /api/recipes/2')).toHaveLength(1)

  // From the menu too: the meal's form does not stay open over a recipe that is gone.
  api.answer('GET /api/recipes', [stew, bare])
  await page.goto('/comida')
  await page
    .getByRole('button', { name: /^Comida.*Lentejas con verduras/ })
    .first()
    .click()
  await page
    .getByRole('dialog', { name: stew.name })
    .getByRole('button', { name: 'Editar' })
    .click()
  api.answer('GET /api/recipes', [bare])
  await form.getByRole('button', { name: 'Eliminar' }).click()
  await form.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(form).toBeHidden()
  await expect(page.getByRole('dialog', { name: stew.name })).toBeHidden()
  await expect(page.getByRole('dialog', { name: 'Comida del lunes' })).toBeHidden()
  expect(api.sent('PUT /api/meals/*/*')).toHaveLength(0)
})

test('editing the recipe clears the ticks, which go by place in the list', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew] })
  const view = await openDetail(page)
  await view.getByLabel('Lentejas: ya lo tengo fuera').check()
  await view.getByRole('button', { name: 'Editar' }).click()
  const form = page.getByRole('dialog', { name: 'Editar receta' })
  api.answer('GET /api/recipes', [{ ...stew, ingredients: stew.ingredients.slice(1) }])
  await form.getByRole('button', { name: 'Quitar el ingrediente 1' }).click()
  await form.getByRole('button', { name: 'Guardar' }).click()
  await expect(form).toBeHidden()
  await expect(view.getByLabel('Zanahoria: ya lo tengo fuera')).not.toBeChecked()
})

test('a free-text meal offers no recipe to see', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [{ ...planned, recipe_id: null, recipe_name: null, title: 'Cena fuera' }],
  })
  await page.goto('/comida')
  await page.getByRole('button', { name: /^Comida.*Cena fuera/ }).click()
  const form = page.getByRole('dialog', { name: 'Comida del lunes' })
  await expect(form.getByLabel('Qué comes')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Ver receta' })).toHaveCount(0)
})

test('it opens as a summary for whoever knows the dish; the detail is one tap away', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/recipes': [stew, bare] })
  const view = await openRecipe(page)
  await expect(view.getByRole('button', { name: 'Resumen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // What goes in and what is done, and nothing to fold or tick.
  await expect(view.getByRole('list', { name: 'Ingredientes' }).getByRole('listitem')).toHaveText([
    'Lentejas90 g',
    'Zanahoria0,5',
    'Salal gusto',
  ])
  await expect(view.getByRole('list', { name: 'Pasos' }).getByRole('listitem')).toHaveText([
    '1Sofreír la verdura',
    '2Cocer las lentejas 20 minutos',
    '3Servir',
  ])
  await expect(view.getByRole('strong')).toHaveText(['20 minutos'])
  await expect(view.getByRole('checkbox')).toHaveCount(0)
  await expect(fold(view, 'Notas')).toHaveCount(0)
  // The servings count in both.
  await view.getByRole('button', { name: 'Más raciones' }).click()
  await expect(view.getByText('180 g').locator('visible=true')).toBeVisible()

  await view.getByRole('button', { name: 'Detalle' }).click()
  await expect(view.getByRole('button', { name: 'Detalle' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(view.getByText('180 g').locator('visible=true')).toBeVisible()
  await view.getByLabel('Lentejas: ya lo tengo fuera').check()
  await fold(view, 'Notas').click()
  // Going back and forth loses neither the ticks nor what was unfolded.
  await view.getByRole('button', { name: 'Resumen' }).click()
  await expect(view.getByRole('checkbox')).toHaveCount(0)
  await view.getByRole('button', { name: 'Detalle' }).click()
  await expect(view.getByLabel('Lentejas: ya lo tengo fuera')).toBeChecked()
  await expect(view.getByText('Mejor de un día para otro.')).toBeVisible()

  // Nothing to sum up: no choice to make.
  await view.getByRole('button', { name: 'Cerrar' }).click()
  const empty = await openRecipe(page, bare.name)
  await expect(empty.getByRole('button', { name: 'Resumen' })).toHaveCount(0)
})

test('a recipe with only notes shows them, with no summary to choose', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': [{ ...bare, notes: 'Preguntar la receta.' }] })
  const view = await openRecipe(page, bare.name)
  await expect(view.getByRole('button', { name: 'Resumen' })).toHaveCount(0)
  await fold(view, 'Notas').click()
  await expect(view.getByText('Preguntar la receta.')).toBeVisible()
})

for (const scheme of ['light', 'dark'] as const) {
  test(`the recipe fits a 375 px phone, with touch targets of 40 px, in ${scheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.setViewportSize({ width: 375, height: 700 })
    await mockApi(page, {
      'GET /api/recipes': [
        {
          ...stew,
          steps: `${stew.steps}\nRemover de vez en cuando durante 10-15 minutos sin dejar que se pegue al fondo de la cazuela`,
          ingredients: [
            ...stew.ingredients,
            { name: 'Pimentón dulce de la Vera ahumado', quantity: 1000, unit: 'cucharaditas' },
          ],
        },
      ],
    })
    const view = await openRecipe(page)
    expect(
      await view.evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBeTruthy()
    await view.getByRole('button', { name: 'Detalle' }).click()
    await fold(view, 'Si se queda corta').click()
    await fold(view, 'Notas').click()
    for (const button of await view.getByRole('button').all()) {
      const box = await button.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(40)
      expect(box?.width).toBeGreaterThanOrEqual(40)
    }
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
      375,
    )
    const dialog = await view.boundingBox()
    expect(dialog?.width).toBeLessThanOrEqual(375)
    expect(
      await view.evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBeTruthy()
  })
}
