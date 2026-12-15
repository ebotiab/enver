// The menu of a week: short on a phone (days gone folded, empty slots on one line), the whole
// grid on a wide screen, a recipe chosen from a list to search, and one button for copying.
import { expect, test, type Page } from '@playwright/test'

import { mockApi } from './api.ts'

// A Thursday: the week has days gone, today, and days to come.
const THURSDAY = new Date('2026-12-03T10:00:00+01:00')

const lentils = {
  id: 2,
  name: 'Lentejas con verduras',
  emoji: '',
  meal_types: ['lunch', 'dinner'],
  minutes: 40,
  steps: 'Cocer las lentejas',
  notes: '',
  ingredients: [
    { name: 'Lentejas', quantity: 90, unit: 'g' },
    { name: 'Zanahoria', quantity: 1, unit: '' },
  ],
}
const porridge = {
  ...lentils,
  id: 1,
  name: 'Avena con fruta',
  meal_types: ['breakfast'],
  minutes: 5,
  ingredients: [],
}
const puree = { ...porridge, id: 3, name: 'Puré de calabaza', meal_types: [], minutes: null }
const RECIPES = [porridge, lentils, puree]

let nextId = 1
function meal(day: string, slot: string, fields: object) {
  return {
    id: nextId++,
    day,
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
const withLentils = { recipe_id: 2, recipe_name: lentils.name }

const WEEK = [
  meal('2026-11-30', 'breakfast', { recipe_id: 1, recipe_name: porridge.name }),
  meal('2026-11-30', 'lunch', { ...withLentils, prepared: true }),
  meal('2026-12-01', 'dinner', { title: 'Cena fuera' }),
  meal('2026-12-03', 'lunch', withLentils),
  meal('2026-12-03', 'dinner', { title: 'Sobras' }),
]

const day = (page: Page, name: string) => page.getByRole('region', { name })
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640

/** The menu of the week of that Thursday. */
async function openMenu(page: Page, meals: object[] = WEEK, now: Date = THURSDAY) {
  const api = await mockApi(page, { 'GET /api/recipes': RECIPES, 'GET /api/meals': meals })
  await page.clock.setFixedTime(now)
  await page.goto('/comida')
  await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
  return api
}

test('on a phone the days gone are folded, and unfold; today is in view', async ({ page }) => {
  test.skip(!isPhone(page), 'a phone')
  await openMenu(page)
  const monday = day(page, 'Lunes, 30 de noviembre')
  const tuesday = day(page, 'Martes, 1 de diciembre')
  const wednesday = day(page, 'Miércoles, 2 de diciembre')
  // Folded: a line that says what the day had, and none of its meals.
  const fold = monday.getByRole('button', { name: /^Lunes/ })
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(fold).toContainText('2 comidas')
  await expect(fold.locator('[data-emoji]')).toHaveCount(2)
  await expect(tuesday.getByRole('button', { name: /^Martes/ })).toContainText('1 comida')
  await expect(wednesday.getByRole('button', { name: /^Miércoles/ })).toContainText(
    'Nada planificado',
  )
  await expect(monday.getByRole('button', { name: /^Comida/ })).toBeHidden()

  // Today and the days to come are whole, and today is what the screen opens on.
  const today = day(page, 'Jueves, 3 de diciembre')
  await expect(today.getByText('Hoy')).toBeInViewport()
  await expect(today.getByRole('button', { name: /^Comida.*Lentejas/ })).toBeVisible()
  await expect(today.getByRole('button', { name: /^Jueves|^Hoy/ })).toHaveCount(0)
  const friday = day(page, 'Viernes, 4 de diciembre')
  await expect(friday.getByRole('button', { name: /^Cena/ })).toBeVisible()
  await expect(friday.getByRole('button', { name: /^Viernes/ })).toHaveCount(0)

  // Unfolded, the day is as any other; and it folds again.
  await fold.click()
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await expect(monday.getByRole('button', { name: /^Comida.*Lentejas/ })).toBeVisible()
  await expect(monday.getByRole('button', { name: /^Cena/ })).toBeVisible()
  await expect(tuesday.getByRole('button', { name: /^Cena/ })).toBeHidden()
  await fold.click()
  await expect(monday.getByRole('button', { name: /^Comida/ })).toBeHidden()
})

test('a phone opens the week on today, whole, however late in the week it is', async ({ page }) => {
  test.skip(!isPhone(page), 'a phone')
  const sunday = '2026-12-06'
  await openMenu(
    page,
    ['breakfast', 'lunch', 'snack', 'dinner'].map((slot) => meal(sunday, slot, withLentils)),
    new Date(`${sunday}T10:00:00+01:00`),
  )
  const today = day(page, 'Domingo, 6 de diciembre')
  // Six folded days are above it: without going to it, its last meal would be off the screen.
  await expect(today.getByRole('button', { name: /^Cena/ })).toBeInViewport({ ratio: 1 })
  await expect(today.getByText('Hoy')).toBeInViewport({ ratio: 1 })
  // And clear of the bar at the bottom of the screen.
  const dinner = await today.getByRole('button', { name: /^Cena/ }).boundingBox()
  const bar = await page.getByRole('navigation').last().boundingBox()
  expect((dinner?.y ?? 0) + (dinner?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)
  // Today is told from the other days by more than its name: a filled label.
  const filled = (name: string, text: string) =>
    day(page, name)
      .getByText(text, { exact: true })
      .evaluate((element) => getComputedStyle(element).backgroundColor)
  expect(await filled('Domingo, 6 de diciembre', 'Hoy')).not.toBe('rgba(0, 0, 0, 0)')
})

test('another week is shown whole on a phone: nothing of it is folded', async ({ page }) => {
  test.skip(!isPhone(page), 'a phone')
  await openMenu(page)
  await page.getByRole('button', { name: 'Semana anterior' }).click()
  const monday = day(page, 'Lunes, 23 de noviembre')
  await expect(monday.getByRole('button', { name: /^Desayuno/ })).toBeVisible()
  await expect(monday.getByRole('button', { name: /^Lunes/ })).toHaveCount(0)
})

test('on a phone the empty slots of a day share one line, after its meals', async ({ page }) => {
  test.skip(!isPhone(page), 'a phone')
  const api = await openMenu(page)
  const top = async (inside: ReturnType<typeof day>, slot: string) =>
    (await inside.getByRole('button', { name: new RegExp(`^${slot}`) }).boundingBox())?.y ?? -1

  // A day with nothing planned is one line of four.
  const saturday = day(page, 'Sábado, 5 de diciembre')
  const line = await top(saturday, 'Desayuno')
  for (const slot of ['Comida', 'Merienda', 'Cena']) {
    expect(await top(saturday, slot)).toBe(line)
  }
  // With meals, what is still empty goes in one line under them.
  const today = day(page, 'Jueves, 3 de diciembre')
  expect(await top(today, 'Desayuno')).toBe(await top(today, 'Merienda'))
  expect(await top(today, 'Desayuno')).toBeGreaterThan(await top(today, 'Cena'))
  // Each is big enough to tap, and adds to its own slot.
  const snack = today.getByRole('button', { name: /^Merienda/ })
  expect((await snack.boundingBox())?.height).toBeGreaterThanOrEqual(40)
  await snack.click()
  const sheet = page.getByRole('dialog', { name: 'Merienda del jueves' })
  await page
    .getByRole('dialog', { name: 'Elegir receta' })
    .getByRole('button', { name: /Puré de calabaza/ })
    .click()
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-03/snack')).toEqual([
    { recipe_id: 3, title: '', servings: 1, note: '', prepared: false },
  ])
})

test('on a wide screen the week is the whole grid: no day is folded', async ({ page }) => {
  test.skip(isPhone(page), 'a wide screen')
  await openMenu(page)
  const monday = day(page, 'Lunes, 30 de noviembre')
  await expect(monday.getByRole('button', { name: /^Lunes/ })).toBeHidden()
  await expect(monday.getByRole('button', { name: /^Comida.*Lentejas/ })).toBeVisible()
  for (const name of [
    'Lunes, 30 de noviembre',
    'Miércoles, 2 de diciembre',
    'Jueves, 3 de diciembre',
    'Domingo, 6 de diciembre',
  ]) {
    for (const slot of ['Desayuno', 'Comida', 'Merienda', 'Cena']) {
      await expect(
        day(page, name).getByRole('button', { name: new RegExp(`^${slot}`) }),
      ).toBeVisible()
    }
  }
  // An empty slot still says how to fill it.
  await expect(monday.getByRole('button', { name: /^Merienda/ }).getByText('Añadir')).toBeVisible()
  // In the order of the day, side by side.
  const today = day(page, 'Jueves, 3 de diciembre')
  const left = async (slot: string) =>
    (await today.getByRole('button', { name: new RegExp(`^${slot}`) }).boundingBox())?.x ?? -1
  expect(await left('Desayuno')).toBeLessThan(await left('Comida'))
})

test('a prepared meal carries a mark, not only words', async ({ page }) => {
  await openMenu(page)
  if (isPhone(page)) {
    await day(page, 'Lunes, 30 de noviembre')
      .getByRole('button', { name: /^Lunes/ })
      .click()
  }
  const monday = day(page, 'Lunes, 30 de noviembre')
  const prepared = monday.getByRole('button', { name: /^Comida/ })
  await expect(prepared.locator('[data-mark="prepared"]')).toBeVisible()
  await expect(prepared).toContainText('Ya preparado')
  await expect(
    monday.getByRole('button', { name: /^Desayuno/ }).locator('[data-mark="prepared"]'),
  ).toHaveCount(0)
})

test('copying and templates are behind one button', async ({ page }) => {
  await openMenu(page)
  const tools = ['Copiar de otra semana', 'Copiar a la semana siguiente', 'Plantillas']
  for (const tool of tools) {
    await expect(page.getByRole('button', { name: tool, exact: true })).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Copiar y plantillas' }).click()
  const sheet = page.getByRole('dialog', { name: 'Copiar y plantillas' })
  for (const tool of tools) {
    await expect(sheet.getByRole('button', { name: tool })).toBeVisible()
  }
  await sheet.getByRole('button', { name: 'Plantillas' }).click()
  await expect(page.getByRole('dialog', { name: 'Plantillas' })).toContainText(
    'Guardar esta semana como plantilla',
  )
})

test('a recipe is chosen from a list to search, by name or by ingredient', async ({ page }) => {
  const api = await openMenu(page)
  await day(page, 'Viernes, 4 de diciembre').getByRole('button', { name: /^Cena/ }).click()
  const picker = page.getByRole('dialog', { name: 'Elegir receta' })
  // The ones meant for dinner first, then the rest.
  await expect(picker.getByRole('listitem')).toHaveText([
    /Lentejas con verduras/,
    /Avena con fruta/,
    /Puré de calabaza/,
  ])
  await expect(picker.getByRole('region', { name: 'Recetas de cena' })).toContainText('Lentejas')
  const search = picker.getByRole('searchbox', { name: 'Buscar receta' })
  await search.fill('pure')
  await expect(picker.getByRole('listitem')).toHaveText([/Puré de calabaza/])
  // By what it is made of, saying which.
  await search.fill('zanah')
  await expect(picker.getByRole('listitem')).toHaveText([/Lentejas con verduras.*Lleva zanahoria/])
  await search.fill('sushi')
  await expect(picker.getByText('Ninguna receta coincide con lo que buscas.')).toBeVisible()
  await search.fill('lent')
  await picker.getByRole('button', { name: /Lentejas con verduras/ }).click()
  await expect(picker).toBeHidden()
  const sheet = page.getByRole('dialog', { name: 'Cena del viernes' })
  await expect(sheet.getByRole('button', { name: /^Receta: Lentejas con verduras/ })).toBeVisible()
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-04/dinner')).toEqual([
    { recipe_id: 2, title: '', servings: 1, note: '', prepared: false },
  ])
})

test('what is typed in the search can be planned as it is, without a recipe', async ({ page }) => {
  const api = await openMenu(page)
  await day(page, 'Viernes, 4 de diciembre').getByRole('button', { name: /^Cena/ }).click()
  const picker = page.getByRole('dialog', { name: 'Elegir receta' })
  await picker.getByRole('searchbox', { name: 'Buscar receta' }).fill('Pizza con amigos')
  await picker.getByRole('button', { name: 'Usar «Pizza con amigos» tal cual' }).click()
  const sheet = page.getByRole('dialog', { name: 'Cena del viernes' })
  await expect(sheet.getByLabel('Qué comes')).toHaveValue('Pizza con amigos')
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-04/dinner')).toEqual([
    { recipe_id: null, title: 'Pizza con amigos', servings: 1, note: '', prepared: false },
  ])
})

test('closing the list without choosing leaves the form, as free text', async ({ page }) => {
  await openMenu(page)
  await day(page, 'Viernes, 4 de diciembre').getByRole('button', { name: /^Cena/ }).click()
  const picker = page.getByRole('dialog', { name: 'Elegir receta' })
  await picker.getByRole('button', { name: 'Cerrar' }).click()
  await expect(picker).toBeHidden()
  const sheet = page.getByRole('dialog', { name: 'Cena del viernes' })
  await expect(sheet.getByRole('button', { name: /^Receta: Texto libre/ })).toBeVisible()
  await expect(sheet.getByLabel('Qué comes')).toBeVisible()
})

test('a planned meal changes its recipe from the same list, opened when asked', async ({
  page,
}) => {
  const api = await openMenu(page)
  const today = day(page, 'Jueves, 3 de diciembre')
  await today.getByRole('button', { name: 'Cambiar comida' }).click()
  const sheet = page.getByRole('dialog', { name: 'Comida del jueves' })
  const picker = page.getByRole('dialog', { name: 'Elegir receta' })
  // The form of a meal already planned opens as it is: the list waits to be asked for.
  await expect(sheet.getByLabel('Raciones')).toBeVisible()
  await expect(picker).toBeHidden()
  await sheet.getByRole('button', { name: /^Receta: Lentejas con verduras/ }).click()
  await picker.getByRole('button', { name: /Puré de calabaza/ }).click()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-03/lunch')).toEqual([
    { recipe_id: 3, title: '', servings: 1, note: '', prepared: false },
  ])
})

test('a meal whose recipe is gone, or of free text, opens its form on a tap', async ({ page }) => {
  await openMenu(page, [
    meal('2026-12-03', 'lunch', { recipe_id: 77, recipe_name: 'Receta archivada' }),
    meal('2026-12-03', 'dinner', { title: 'Sobras' }),
  ])
  const today = day(page, 'Jueves, 3 de diciembre')
  // Nothing to read, so no second way in: the meal itself is the way to its form.
  await expect(today.getByRole('button', { name: /^Cambiar/ })).toHaveCount(0)
  await today.getByRole('button', { name: /^Comida.*Receta archivada/ }).click()
  const lunch = page.getByRole('dialog', { name: 'Comida del jueves' })
  await expect(lunch.getByRole('button', { name: /^Receta: Receta archivada/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await today.getByRole('button', { name: /^Cena.*Sobras/ }).click()
  await expect(
    page.getByRole('dialog', { name: 'Cena del jueves' }).getByLabel('Qué comes'),
  ).toHaveValue('Sobras')
})
