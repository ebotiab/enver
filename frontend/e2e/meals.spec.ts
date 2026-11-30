import { expect, test } from '@playwright/test'

import { mockApi, NOW, TODAY } from './api.ts'

const NOW_ISO = NOW.toISOString()

const lentils = {
  id: 2,
  name: 'Lentejas con verduras',
  meal_types: ['lunch', 'dinner'],
  minutes: 40,
  steps: 'Cocer las lentejas\nSofreír la verdura',
  notes: '',
  ingredients: [
    { name: 'Lentejas', quantity: 90, unit: 'g' },
    { name: 'Sal', quantity: null, unit: '' },
  ],
}

const porridge = {
  id: 1,
  name: 'Avena con fruta',
  meal_types: ['breakfast'],
  minutes: 5,
  steps: '',
  notes: '',
  ingredients: [],
}

const puree = { ...porridge, id: 3, name: 'Puré de calabaza', meal_types: [], minutes: null }

function meal(day: string, slot: string, fields: object) {
  return {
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
  }
}

function line(name: string, fields: object) {
  return {
    key: `${name.toLowerCase()}|g`,
    name,
    unit: 'g',
    needed: null,
    in_pantry: null,
    to_buy: null,
    covered: false,
    recipes: ['Lentejas con verduras'],
    checked: false,
    ...fields,
  }
}

const shopping = {
  week_start: TODAY,
  lines: [
    line('Lentejas', { needed: 180, in_pantry: 100, to_buy: 80 }),
    line('Zanahoria', { key: 'zanahoria|', unit: '', needed: 2, to_buy: 2, checked: true }),
    line('Sal', { key: 'sal|', unit: '', covered: true }),
  ],
  extras: [{ id: 5, name: 'Papel de cocina', checked: false }],
}

test('shows each planned meal in its day and slot', async ({ page }) => {
  await mockApi(page, {
    'GET /api/meals': [
      meal(TODAY, 'lunch', {
        recipe_id: 2,
        recipe_name: 'Lentejas con verduras',
        servings: 2,
        prepared: true,
        note: 'Con arroz',
      }),
      meal('2026-12-02', 'dinner', { id: 2, title: 'Cena fuera' }),
    ],
  })
  await page.goto('/comida')
  await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
  const monday = page.getByRole('region', { name: 'Lunes, 30 de noviembre' })
  await expect(monday.getByText('Hoy')).toBeVisible()
  const lunch = monday.getByRole('button', { name: /^Comida/ })
  await expect(lunch).toContainText('Lentejas con verduras')
  await expect(lunch).toContainText('2 raciones, ya preparado')
  await expect(lunch).toContainText('Con arroz')
  await expect(monday.getByRole('button', { name: /^Desayuno/ })).toContainText('Añadir')
  const wednesday = page.getByRole('region', { name: 'Miércoles, 2 de diciembre' })
  await expect(wednesday.getByRole('button', { name: /^Cena/ })).toContainText('Cena fuera')
})

test('plans an empty slot with a recipe', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': [porridge, lentils] })
  await page.goto('/comida')
  const tuesday = page.getByRole('region', { name: 'Martes, 1 de diciembre' })
  await tuesday.getByRole('button', { name: /^Cena/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Cena del martes' })
  await sheet.getByLabel('Receta').selectOption('Lentejas con verduras')
  await sheet.getByLabel('Raciones').fill('1,5')
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-01/dinner')).toEqual([
    { recipe_id: 2, title: '', servings: 1.5, note: '', prepared: false },
  ])
})

test('plans a slot with free text, already prepared', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': [porridge, lentils] })
  await page.goto('/comida')
  const friday = page.getByRole('region', { name: 'Viernes, 4 de diciembre' })
  await friday.getByRole('button', { name: /^Comida/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Comida del viernes' })
  await sheet.getByLabel('Qué comes').fill('Sobras')
  await sheet.getByLabel('Ya está preparado').check()
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-04/lunch')).toEqual([
    { recipe_id: null, title: 'Sobras', servings: 1, note: '', prepared: true },
  ])
})

test('shows how to cook a planned recipe, for the servings planned', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [porridge, lentils],
    'GET /api/meals': [
      meal(TODAY, 'lunch', { recipe_id: 2, recipe_name: 'Lentejas con verduras', servings: 2 }),
    ],
  })
  await page.goto('/comida')
  await page.getByRole('button', { name: /^Comida.*Lentejas con verduras/ }).click()
  await page
    .getByRole('dialog', { name: 'Comida del lunes' })
    .getByRole('button', { name: 'Ver receta' })
    .click()
  const recipe = page.getByRole('dialog', { name: 'Lentejas con verduras' })
  await expect(recipe.getByText('Para 2 raciones, 40 min')).toBeVisible()
  // 90 g for one serving, two servings planned.
  const [ingredients, steps] = [recipe.getByRole('list').first(), recipe.getByRole('list').last()]
  await expect(ingredients.getByRole('listitem')).toHaveText(['Lentejas180 g', 'Salal gusto'])
  await expect(steps.getByRole('listitem')).toHaveText(['Cocer las lentejas', 'Sofreír la verdura'])
  await recipe.getByRole('button', { name: 'Volver' }).click()
  await expect(page.getByRole('dialog', { name: 'Comida del lunes' })).toBeVisible()
})

test('removes a planned meal, asking first', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/meals': [meal('2026-12-02', 'dinner', { title: 'Cena fuera' })],
  })
  await page.goto('/comida')
  await page.getByRole('button', { name: /Cena fuera/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Cena del miércoles' })
  await expect(sheet.getByLabel('Qué comes')).toHaveValue('Cena fuera')
  await sheet.getByRole('button', { name: 'Eliminar' }).click()
  expect(api.sent('DELETE /api/meals/2026-12-02/dinner')).toHaveLength(0)
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('DELETE /api/meals/2026-12-02/dinner')).toHaveLength(1)
})

test('shows the same week in the menu and in the shopping list', async ({ page }) => {
  const requested: string[] = []
  const record = (answer: unknown) => (route: { request: () => { url: () => string } }) => {
    const url = new URL(route.request().url())
    requested.push(url.pathname + url.search)
    return answer
  }
  await mockApi(page, {
    'GET /api/meals': record([]),
    'GET /api/shopping/*': record({ week_start: '2026-12-07', lines: [], extras: [] }),
  })
  await page.goto('/comida')
  await page.getByRole('button', { name: 'Semana siguiente' }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 7 dic al 13 dic' })).toBeVisible()
  await expect.poll(() => requested).toContain('/api/meals?start=2026-12-07&end=2026-12-13')

  await page.getByRole('tab', { name: 'Compra' }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 7 dic al 13 dic' })).toBeVisible()
  await expect(page).toHaveURL(/semana=2026-12-07/)
  await expect.poll(() => requested).toContain('/api/shopping/2026-12-07')
  expect(requested).not.toContain(`/api/shopping/${TODAY}`)

  await page.getByRole('button', { name: 'Esta semana' }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 30 nov al 6 dic' })).toBeVisible()
  await expect(page).not.toHaveURL(/semana=/)
})

test('lists what to buy with its amount, and what is already at home', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  // Zanahoria is ticked; Lentejas and the extra are not; Sal is covered and does not count.
  await expect(page.getByText('1 de 3 comprado')).toBeVisible()
  await expect(page.getByText('80 g', { exact: true })).toBeVisible()
  await expect(page.getByText('Necesitas 180 g, tienes 100 g')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Zanahoria' })).toBeChecked()

  await expect(page.getByRole('heading', { name: 'Ya en casa' })).toBeVisible()
  await expect(page.getByText('Sal', { exact: true })).toBeVisible()
  await expect(page.getByText('Hay en la despensa')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Sal' })).toHaveCount(0)

  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await expect
    .poll(() => api.sent(`PUT /api/shopping/${TODAY}/checks`))
    .toEqual([{ key: 'lentejas|g', checked: true }])
})

test('adds, ticks and removes other things to buy', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByLabel('Otra cosa que comprar').fill('Pilas')
  await page.getByLabel('Otra cosa que comprar').press('Enter')
  await expect(page.getByLabel('Otra cosa que comprar')).toHaveValue('')
  expect(api.sent(`POST /api/shopping/${TODAY}/extras`)).toEqual([
    { name: 'Pilas', checked: false },
  ])

  await page.getByRole('checkbox', { name: 'Papel de cocina' }).check()
  await expect
    .poll(() => api.sent('PUT /api/shopping/extras/5'))
    .toEqual([{ name: 'Papel de cocina', checked: true }])
  await page.getByRole('button', { name: 'Quitar Papel de cocina' }).click()
  await expect.poll(() => api.sent('DELETE /api/shopping/extras/5')).toHaveLength(1)
})

test('points to the menu when the week has nothing to buy', async ({ page }) => {
  await mockApi(page)
  await page.goto('/comida?v=compra')
  await expect(page.getByText('Esta semana todavía no tiene menú.')).toBeVisible()
  await page.getByRole('button', { name: 'Ir al menú' }).click()
  await expect(page.getByRole('tab', { name: 'Menú' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('region', { name: 'Lunes, 30 de noviembre' })).toBeVisible()
})

test('shows the pantry and adds an item to it', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/pantry': [
      { id: 2, name: 'Aceite de oliva', quantity: null, unit: '', note: '', updated_at: NOW_ISO },
      { id: 1, name: 'Arroz', quantity: 500, unit: 'g', note: 'Integral', updated_at: NOW_ISO },
    ],
  })
  await page.goto('/comida?v=despensa')
  await expect(page.getByRole('button', { name: /Aceite de oliva.*hay/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Arroz.*Integral.*500 g/ })).toBeVisible()
  await page.getByRole('button', { name: 'Añadir a la despensa' }).click()
  const sheet = page.getByRole('dialog', { name: 'Añadir a la despensa' })
  await sheet.getByLabel('Producto').fill('Garbanzos')
  await sheet.getByLabel('Cantidad').fill('1,5')
  await sheet.getByLabel('Unidad').fill('kg')
  await sheet.getByRole('button', { name: 'Añadir a la despensa' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/pantry')).toEqual([
    { name: 'Garbanzos', quantity: 1.5, unit: 'kg', note: '' },
  ])
})

test('says so when the pantry already has that item and unit', async ({ page }) => {
  await mockApi(page)
  // Registered after `mockApi`, so it answers first: the API refuses a duplicate with a 409.
  await page.route('**/api/pantry', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 409,
          json: { detail: 'The pantry already has that item and unit.' },
        })
      : route.fallback(),
  )
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: 'Añadir a la despensa' }).click()
  const sheet = page.getByRole('dialog', { name: 'Añadir a la despensa' })
  await sheet.getByLabel('Producto').fill('Arroz')
  await sheet.getByRole('button', { name: 'Añadir a la despensa' }).click()
  await expect(sheet.getByRole('alert')).toHaveText(
    'Ya tienes ese producto con esa unidad en la despensa.',
  )
})

test('edits a pantry item, keeping "there is some" when the quantity is empty', async ({
  page,
}) => {
  const api = await mockApi(page, {
    'GET /api/pantry': [
      { id: 1, name: 'Arroz', quantity: 500, unit: 'g', note: '', updated_at: NOW_ISO },
    ],
  })
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: /Arroz/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar producto' })
  await expect(sheet.getByLabel('Cantidad')).toHaveValue('500')
  await sheet.getByLabel('Cantidad').fill('')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/pantry/1')).toEqual([
    { name: 'Arroz', quantity: null, unit: 'g', note: '' },
  ])
})

test('writes a new recipe with an ingredient', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/comida?v=recetas')
  await page.getByRole('button', { name: 'Nueva receta' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva receta' })
  await sheet.getByLabel('Nombre').fill('Lentejas con verduras')
  await sheet.getByRole('checkbox', { name: 'Cena' }).check()
  await sheet.getByRole('checkbox', { name: 'Comida' }).check()
  await sheet.getByLabel('Minutos').fill('40')
  await sheet.getByLabel('Ingrediente 1', { exact: true }).fill('Lentejas')
  await sheet.getByLabel('Cantidad del ingrediente 1').fill('un puñado')
  await sheet.getByLabel('Unidad del ingrediente 1').fill('g')
  await sheet.getByLabel('Pasos').fill('Cocer las lentejas\nSofreír la verdura')

  // A quantity that is not a number is not sent: the form says what to fix.
  await sheet.getByRole('button', { name: 'Añadir receta' }).click()
  await expect(sheet.getByRole('alert')).toContainText('Revisa los ingredientes marcados')
  expect(api.sent('POST /api/recipes')).toHaveLength(0)

  await sheet.getByLabel('Cantidad del ingrediente 1').fill('90')
  await sheet.getByRole('button', { name: 'Añadir receta' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/recipes')).toEqual([
    {
      name: 'Lentejas con verduras',
      meal_types: ['lunch', 'dinner'],
      minutes: 40,
      steps: 'Cocer las lentejas\nSofreír la verdura',
      notes: '',
      ingredients: [{ name: 'Lentejas', quantity: 90, unit: 'g' }],
    },
  ])
})

test('finds a recipe by name and edits its ingredients', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': [porridge, lentils, puree] })
  await page.goto('/comida?v=recetas')
  await expect(
    page.getByRole('button', { name: /Lentejas con verduras.*Comida y cena.*40 min/ }),
  ).toBeVisible()
  await page.getByLabel('Buscar receta').fill('pure')
  await expect(page.getByRole('button', { name: /Puré de calabaza/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /Lentejas con verduras/ })).toHaveCount(0)

  await page.getByLabel('Buscar receta').fill('lentejas')
  await page.getByRole('button', { name: /Lentejas con verduras/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar receta' })
  await expect(sheet.getByRole('checkbox', { name: 'Cena' })).toBeChecked()
  await sheet.getByRole('button', { name: 'Quitar el ingrediente 2' }).click()
  await sheet.getByRole('button', { name: 'Añadir ingrediente' }).click()
  await sheet.getByLabel('Ingrediente 2', { exact: true }).fill('Zanahoria')
  await sheet.getByLabel('Cantidad del ingrediente 2').fill('0,5')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/recipes/2')).toEqual([
    {
      name: 'Lentejas con verduras',
      meal_types: ['lunch', 'dinner'],
      minutes: 40,
      steps: 'Cocer las lentejas\nSofreír la verdura',
      notes: '',
      ingredients: [
        { name: 'Lentejas', quantity: 90, unit: 'g' },
        { name: 'Zanahoria', quantity: 0.5, unit: '' },
      ],
    },
  ])
})

test('fits a 375 px phone without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  await mockApi(page, {
    'GET /api/recipes': [porridge, lentils, puree],
    'GET /api/shopping/*': shopping,
    'GET /api/pantry': [
      { id: 1, name: 'Arroz', quantity: 500, unit: 'g', note: 'Integral', updated_at: NOW_ISO },
    ],
    'GET /api/meals': [
      meal(TODAY, 'lunch', {
        recipe_id: 2,
        recipe_name: 'Lentejas con verduras',
        servings: 2,
        prepared: true,
        note: 'Con arroz y un poco de pan del día anterior',
      }),
    ],
  })
  const shown = {
    menu: page.getByRole('region', { name: 'Domingo, 6 de diciembre' }),
    compra: page.getByRole('heading', { name: 'Otras cosas' }),
    despensa: page.getByRole('button', { name: /Arroz/ }),
    recetas: page.getByRole('button', { name: /Puré de calabaza/ }),
  }
  for (const [view, landmark] of Object.entries(shown)) {
    await page.goto(`/comida?v=${view}`)
    await expect(landmark).toBeVisible()
    const overflow = await page
      .locator('html')
      .evaluate((html) => html.scrollWidth - html.clientWidth)
    expect(overflow, `sideways overflow in ${view}`).toBe(0)
  }
})
