// The list of recipes (issue 163, part 4): narrowed by a meal of the day, «Rápidas» and a search
// that also looks in the ingredients; what each recipe has written down; and a recipe taken from
// its own view to a day and a meal of the menu.
import { expect, test, type Page } from '@playwright/test'

import { mockApi } from './api.ts'

const recipe = (id: number, name: string, fields: object) => ({
  id,
  name,
  emoji: '',
  meal_types: [] as string[],
  minutes: null as number | null,
  steps: '',
  notes: '',
  ingredients: [] as object[],
  stretch: [],
  ...fields,
})

const porridge = recipe(1, 'Avena con fruta', {
  meal_types: ['breakfast', 'snack'],
  minutes: 5,
  ingredients: [{ name: 'Avena', quantity: 50, unit: 'g' }],
})
const stew = recipe(2, 'Lentejas con verduras', {
  meal_types: ['lunch', 'dinner'],
  minutes: 40,
  steps: 'Sofreír la verdura\nCocer las lentejas 20 minutos\nServir',
  ingredients: [
    { name: 'Lentejas', quantity: 90, unit: 'g' },
    { name: 'Calabacín', quantity: 0.5, unit: '' },
    { name: 'Sal', quantity: null, unit: '' },
  ],
})
const salad = recipe(3, 'Ensalada templada', {
  meal_types: ['dinner'],
  minutes: 20,
  steps: 'Mezclar',
  ingredients: [
    { name: 'Tomate', quantity: 1, unit: '' },
    { name: 'Calabacín', quantity: 1, unit: '' },
  ],
})
const bare = recipe(4, 'Plato sorpresa', {})
const all = [porridge, stew, salad, bare]

const meal = (day: string, slot: string, fields: object) => ({
  id: 1,
  day,
  slot,
  recipe_id: null,
  recipe_name: null,
  title: '',
  servings: 1,
  note: '',
  prepared: false,
  ...fields,
})

/** The recipes the list shows, and their names in order. */
const rows = (page: Page) => page.locator('[data-recipe]')
const names = (page: Page) =>
  rows(page).evaluateAll((found) => found.map((row) => row.getAttribute('data-recipe')))
const filter = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Filtrar recetas' }).getByRole('button', { name })

async function openList(page: Page) {
  await page.goto('/comida?v=recetas')
  await expect(rows(page)).toHaveCount(all.length)
}

test('each recipe says how many ingredients it has and whether it has steps', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': all })
  await openList(page)
  await expect(rows(page)).toContainText([
    '1 ingrediente · sin pasos',
    '3 ingredientes · 3 pasos',
    '2 ingredientes · 1 paso',
    'Sin ingredientes · sin pasos',
  ])
})

test('the list is filtered by a meal of the day', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': all })
  await openList(page)
  await filter(page, 'Cena').click()
  await expect(filter(page, 'Cena')).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => names(page)).toEqual([stew.name, salad.name])
  await expect(page.getByRole('status')).toHaveText('2 de 4 recetas')
  // One meal at a time: another one takes its place.
  await filter(page, 'Desayuno').click()
  await expect(filter(page, 'Cena')).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => names(page)).toEqual([porridge.name])
  // Tapped again, it is off.
  await filter(page, 'Desayuno').click()
  await expect(rows(page)).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Quitar filtros' })).toHaveCount(0)
})

test('«Rápidas» keeps the recipes of up to 20 minutes, alone or with a meal', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': all })
  await openList(page)
  await filter(page, 'Rápidas').click()
  // A recipe that does not say its minutes is not quick.
  await expect.poll(() => names(page)).toEqual([porridge.name, salad.name])
  await filter(page, 'Cena').click()
  await expect.poll(() => names(page)).toEqual([salad.name])
})

test('the search finds by name and by ingredient, and says which ingredient', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': all })
  await openList(page)
  await page.getByLabel('Buscar receta').fill('ensa')
  await expect.poll(() => names(page)).toEqual([salad.name])
  await expect(rows(page)).not.toContainText('Lleva')
  // No accents needed, and no recipe is called that: both have it.
  await page.getByLabel('Buscar receta').fill('calabacin')
  await expect.poll(() => names(page)).toEqual([stew.name, salad.name])
  await expect(rows(page)).toContainText(['Lleva calabacín', 'Lleva calabacín'])
  await filter(page, 'Rápidas').click()
  await expect.poll(() => names(page)).toEqual([salad.name])
})

test('filters that find nothing say so and offer to take them away', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': all })
  await openList(page)
  await filter(page, 'Merienda').click()
  await page.getByLabel('Buscar receta').fill('lentejas')
  await expect(rows(page)).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText('Ninguna receta coincide con lo que buscas.')
  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  await expect(rows(page)).toHaveCount(4)
  await expect(page.getByLabel('Buscar receta')).toHaveValue('')
  await expect(filter(page, 'Merienda')).toHaveAttribute('aria-pressed', 'false')
})

async function openAdding(page: Page) {
  await openList(page)
  await rows(page).filter({ hasText: stew.name }).click()
  const view = page.getByRole('dialog', { name: stew.name })
  await view.getByRole('button', { name: 'Añadir al menú' }).click()
  return { view, adding: page.getByRole('dialog', { name: 'Añadir al menú' }) }
}

test('a recipe is added to the menu from its view: a day and a meal of the week', async ({
  page,
}) => {
  const api = await mockApi(page, {
    'GET /api/recipes': all,
    'GET /api/meals': [meal('2026-12-01', 'lunch', { title: 'Sobras' })],
  })
  await page.goto('/comida?v=recetas')
  await rows(page).filter({ hasText: stew.name }).click()
  const view = page.getByRole('dialog', { name: stew.name })
  // Planned for the servings the view shows.
  await view.getByRole('button', { name: 'Más raciones' }).click()
  await view.getByRole('button', { name: 'Añadir al menú' }).click()
  const adding = page.getByRole('dialog', { name: 'Añadir al menú' })
  await expect(adding.getByText('Se añade para 2 raciones.')).toBeVisible()
  await expect(adding.getByRole('region')).toHaveCount(7)
  const add = adding.getByRole('button', { name: 'Añadir al menú' })
  // Nothing to add until a meal is chosen.
  await expect(add).toBeDisabled()
  const tuesday = adding.getByRole('region', { name: 'Martes, 1 de diciembre' })
  // What is planned is shown where it is, and is not replaced from here.
  await expect(tuesday.getByRole('button', { name: /^Comida/ })).toContainText('Sobras')
  await expect(tuesday.getByRole('button', { name: /^Comida/ })).toBeDisabled()
  await tuesday.getByRole('button', { name: /^Cena/ }).click()
  await expect(tuesday.getByRole('button', { name: /^Cena/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await add.click()
  await expect(adding).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-01/dinner')).toEqual([
    { recipe_id: 2, title: '', servings: 2, note: '', prepared: false },
  ])
  // Said in the recipe, which is still open underneath.
  await expect(view.getByText('Añadida al menú del martes 1 dic (cena).')).toBeVisible()
  await expect(view.getByRole('button', { name: 'Cocinar' })).toBeVisible()
})

test('a recipe can be added to another week, and only one meal is chosen', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': all })
  const { adding } = await openAdding(page)
  const today = adding.getByRole('region', { name: 'Lunes, 30 de noviembre' })
  await expect(today).toContainText('Hoy')
  await today.getByRole('button', { name: /^Cena/ }).click()
  await adding.getByRole('button', { name: 'Semana siguiente' }).click()
  // The choice was for the week left behind.
  await expect(adding.getByRole('button', { name: 'Añadir al menú' })).toBeDisabled()
  const friday = adding.getByRole('region', { name: 'Viernes, 11 de diciembre' })
  await friday.getByRole('button', { name: /^Comida/ }).click()
  await friday.getByRole('button', { name: /^Cena/ }).click()
  await expect(adding.getByRole('button', { pressed: true })).toHaveCount(1)
  await adding.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(adding).toBeHidden()
  expect(api.sent('PUT /api/meals/*/*')).toEqual([
    { recipe_id: 2, title: '', servings: 1, note: '', prepared: false },
  ])
  expect(api.sent('PUT /api/meals/2026-12-11/dinner')).toHaveLength(1)
})

test('the days of the week that have passed are not offered', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': all })
  // A Thursday.
  await page.clock.setFixedTime(new Date('2026-12-03T10:00:00+01:00'))
  const { adding } = await openAdding(page)
  await expect(adding.getByRole('region')).toHaveCount(4)
  await expect(adding.getByRole('region').first()).toHaveAccessibleName('Jueves, 3 de diciembre')
})

test('a week that is over offers no day, and says so', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': all })
  const { adding } = await openAdding(page)
  const add = adding.getByRole('button', { name: 'Añadir al menú' })
  await adding.getByRole('button', { name: 'Semana anterior' }).click()
  await expect(adding.getByText('Esa semana ya ha pasado.')).toBeVisible()
  await expect(adding.getByRole('region')).toHaveCount(0)
  await expect(add).toBeDisabled()
  // Back in this week, there are its days again.
  await adding.getByRole('button', { name: 'Esta semana' }).click()
  await expect(adding.getByRole('region')).toHaveCount(7)
  expect(api.sent('PUT /api/meals/*/*')).toHaveLength(0)
})
