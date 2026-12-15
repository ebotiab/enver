// Emojis and colour in the meals area (issue 163, part 1): every recipe is drawn, without anyone
// having to choose how, and each meal of the day has its own colour.
import { expect, test, type Locator } from '@playwright/test'

import { mockApi, TODAY } from './api.ts'

function recipe(id: number, name: string, fields: object = {}) {
  return {
    id,
    name,
    emoji: '',
    meal_types: ['lunch'],
    minutes: 30,
    steps: 'Un paso',
    notes: '',
    ingredients: [],
    stretch: [],
    ...fields,
  }
}

// One with a saved emoji, one drawn from its name, one whose name says nothing.
const paella = recipe(1, 'Arroz de domingo', { emoji: '🥘' })
const lentils = recipe(2, 'Lentejas con verduras')
const surprise = recipe(3, 'Plato sorpresa')
const RECIPES = [paella, lentils, surprise]

function meal(id: number, slot: string, fields: object) {
  return {
    id,
    day: TODAY,
    slot,
    recipe_id: null,
    recipe_name: null,
    title: '',
    servings: 1,
    note: '',
    prepared: false,
    ...fields,
  }
}

/** Waits until what is drawn inside something is this emoji; '' is the neutral mark. */
async function expectDrawn(inside: Locator, emoji: string) {
  await expect(inside.locator('[data-emoji]')).toHaveAttribute('data-emoji', emoji)
}

test('the menu draws each meal: saved emoji, one from the name, or a neutral mark', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/recipes': RECIPES,
    'GET /api/meals': [
      meal(1, 'breakfast', { recipe_id: 1, recipe_name: paella.name }),
      meal(2, 'lunch', { recipe_id: 2, recipe_name: lentils.name }),
      meal(3, 'snack', { recipe_id: 3, recipe_name: surprise.name }),
      meal(4, 'dinner', { title: 'Cena fuera' }),
    ],
  })
  await page.goto('/comida')
  const today = page.getByRole('region', { name: 'Lunes, 30 de noviembre' })
  // The saved one wins over what the name would draw (rice).
  await expectDrawn(today.getByRole('button', { name: /^Desayuno/ }), '🥘')
  await expectDrawn(today.getByRole('button', { name: /^Comida/ }), '🍲')
  await expectDrawn(today.getByRole('button', { name: /^Merienda/ }), '')
  await expectDrawn(today.getByRole('button', { name: /^Cena/ }), '')
  // Every planned meal has its box, so the names line up; an empty slot has none.
  const tuesday = page.getByRole('region', { name: 'Martes, 1 de diciembre' })
  await expect(tuesday.locator('[data-emoji]')).toHaveCount(0)
  // The drawing is decoration: the button is still named by its slot and its meal.
  await expect(
    today.getByRole('button', { name: 'Comida Lentejas con verduras', exact: true }),
  ).toBeVisible()
})

test('each meal of the day has its own colour, with its name always there', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': RECIPES,
    'GET /api/meals': [
      meal(1, 'breakfast', { title: 'Uno' }),
      meal(2, 'lunch', { title: 'Dos' }),
      meal(3, 'snack', { title: 'Tres' }),
      meal(4, 'dinner', { title: 'Cuatro' }),
    ],
  })
  await page.goto('/comida')
  const today = page.getByRole('region', { name: 'Lunes, 30 de noviembre' })
  const colours = new Set<string>()
  for (const slot of ['Desayuno', 'Comida', 'Merienda', 'Cena']) {
    const button = today.getByRole('button', { name: new RegExp(`^${slot}`) })
    await expect(button.getByText(slot, { exact: true })).toBeVisible()
    // The edge is the card's, which holds the meal and, with a recipe, the way to change it.
    colours.add(
      await button.evaluate((element) => getComputedStyle(element.parentElement!).borderLeftColor),
    )
  }
  expect(colours.size).toBe(4)
})

test('the list of recipes and the recipe picker draw them too', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': RECIPES })
  await page.goto('/comida?v=recetas')
  await expectDrawn(page.getByRole('button', { name: /Arroz de domingo/ }), '🥘')
  await expectDrawn(page.getByRole('button', { name: /Lentejas con verduras/ }), '🍲')
  await expectDrawn(page.getByRole('button', { name: /Plato sorpresa/ }), '')

  await page.goto('/comida')
  const tuesday = page.getByRole('region', { name: 'Martes, 1 de diciembre' })
  await tuesday.getByRole('button', { name: /^Comida/ }).click()
  const picker = page.getByRole('dialog', { name: 'Elegir receta' })
  await expectDrawn(picker.getByRole('button', { name: /Arroz de domingo/ }), '🥘')
  await expectDrawn(picker.getByRole('button', { name: /Lentejas con verduras/ }), '🍲')
  await expectDrawn(picker.getByRole('button', { name: /Plato sorpresa/ }), '')
  // Chosen, it is drawn in the form too, next to its name.
  await picker.getByRole('button', { name: /Arroz de domingo/ }).click()
  await expectDrawn(
    page
      .getByRole('dialog', { name: 'Comida del martes' })
      .getByRole('button', { name: /^Receta/ }),
    '🥘',
  )
})

test('cooking mode opens with the recipe’s drawing', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': RECIPES,
    'GET /api/meals': [meal(1, 'lunch', { recipe_id: 1, recipe_name: paella.name })],
  })
  await page.goto('/comida')
  const today = page.getByRole('region', { name: 'Lunes, 30 de noviembre' })
  // A tap on the meal opens its recipe, and from there it is cooked.
  await today.getByRole('button', { name: /^Comida/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cocinar' }).click()
  const cooking = page.getByRole('dialog', { name: 'Arroz de domingo' })
  await expect(cooking.getByText('Para 1 ración, 30 min')).toBeVisible()
  // The one on screen: the recipe's view waits, hidden, behind cooking mode.
  await expect(cooking.locator('[data-emoji]:visible')).toHaveAttribute('data-emoji', '🥘')
})

test('a new recipe needs no emoji: the form sends none and says it is picked alone', async ({
  page,
}) => {
  const api = await mockApi(page)
  await page.goto('/comida?v=recetas')
  await page.getByRole('button', { name: 'Nueva receta' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva receta' })
  await sheet.getByLabel('Nombre').fill('Lentejas')
  await expect(sheet.getByText('Si lo dejas vacío, se elige solo por el nombre.')).toBeVisible()
  // What the name would draw shows as a hint, never as a value.
  await expect(sheet.getByLabel('Emoji')).toHaveValue('')
  await expect(sheet.getByLabel('Emoji')).toHaveAttribute('placeholder', '🍲')
  await sheet.getByRole('button', { name: 'Añadir receta' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/recipes')).toEqual([
    expect.objectContaining({ name: 'Lentejas', emoji: '' }),
  ])
})

test('the form keeps a recipe’s own emoji, changes it, and refuses a word', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': RECIPES })
  await page.goto('/comida?v=recetas')
  await page.getByRole('button', { name: /Arroz de domingo/ }).click()
  // The recipe opens to read; its form is behind «Editar».
  await page.getByRole('dialog').getByRole('button', { name: 'Editar' }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar receta' })
  await expect(sheet.getByLabel('Emoji')).toHaveValue('🥘')

  await sheet.getByLabel('Emoji').fill('Arroz')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet.getByRole('alert')).toContainText('Escribe un solo emoji, o déjalo vacío.')
  expect(api.sent('PUT /api/recipes/1')).toHaveLength(0)

  await sheet.getByLabel('Emoji').fill('🍚')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/recipes/1')).toEqual([
    expect.objectContaining({ name: 'Arroz de domingo', emoji: '🍚' }),
  ])
})

test('the drawn menu fits a 375 px phone without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 })
  await mockApi(page, {
    'GET /api/recipes': RECIPES,
    'GET /api/meals': [
      meal(1, 'lunch', {
        recipe_id: 2,
        recipe_name: 'Lentejas con verduras de temporada y arroz integral',
        servings: 2,
        prepared: true,
      }),
    ],
  })
  await page.goto('/comida')
  await expect(page.getByRole('button', { name: /^Comida Lentejas/ })).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})
