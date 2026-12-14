import { expect, test, type Page, type Route } from '@playwright/test'

import { mockApi, NOW, profile, TODAY } from './api.ts'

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

/** Opens one of the ways to copy a menu, all behind «Copiar y plantillas». */
async function openTool(page: Page, tool: string) {
  await page.getByRole('button', { name: 'Copiar y plantillas' }).click()
  await page
    .getByRole('dialog', { name: 'Copiar y plantillas' })
    .getByRole('button', { name: tool })
    .click()
}

/** The list a slot's recipe is chosen from: it opens by itself over the form of an empty slot. */
const picker = (page: Page) => page.getByRole('dialog', { name: 'Elegir receta' })

async function pickRecipe(page: Page, name: string) {
  await picker(page)
    .getByRole('button', { name: new RegExp(name) })
    .click()
}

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
    section_id: null as number | null,
    ...fields,
  }
}

const sections = [
  { id: 1, name: 'Fruta y verdura', position: 0 },
  { id: 2, name: 'Lácteos y huevos', position: 1 },
  { id: 3, name: 'Despensa', position: 2 },
]

const lentils_ = line('Lentejas', { needed: 180, in_pantry: 100, to_buy: 80 })
const carrot = line('Zanahoria', {
  key: 'zanahoria|',
  unit: '',
  needed: 2,
  to_buy: 2,
  checked: true,
  section_id: 1,
})

const shopping = {
  week_start: TODAY,
  lines: [lentils_, carrot, line('Sal', { key: 'sal|', unit: '', covered: true })],
  extras: [{ id: 5, name: 'Papel de cocina', checked: false, section_id: null }],
  sections,
  // As the API gives them: by section in the order of the route, without a section last.
  groups: [
    { section_id: 1, name: 'Fruta y verdura', lines: [carrot], extras: [] },
    { section_id: null, name: 'Sin sección', lines: [lentils_], extras: [] },
  ],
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
  await pickRecipe(page, 'Lentejas con verduras')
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
  await picker(page).getByRole('button', { name: 'Escribir otra cosa' }).click()
  await sheet.getByLabel('Qué comes').fill('Sobras')
  await sheet.getByLabel('Ya está preparado').check()
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-04/lunch')).toEqual([
    { recipe_id: null, title: 'Sobras', servings: 1, note: '', prepared: true },
  ])
})

test('a new meal starts with the person’s serving, which can be changed', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/profile': { ...profile, portion_factor: 1.2 },
    'GET /api/recipes': [porridge, lentils],
  })
  await page.goto('/comida')
  const tuesday = page.getByRole('region', { name: 'Martes, 1 de diciembre' })
  await tuesday.getByRole('button', { name: /^Cena/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Cena del martes' })
  await pickRecipe(page, 'Lentejas con verduras')
  await expect(sheet.getByLabel('Raciones')).toHaveValue('1,2')
  await expect(sheet).toContainText('Tu ración es 1,2 (en Ajustes).')
  await sheet.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(sheet).toBeHidden()

  // For two, the person doubles it.
  await tuesday.getByRole('button', { name: /^Comida/ }).click()
  const lunch = page.getByRole('dialog', { name: 'Comida del martes' })
  await pickRecipe(page, 'Lentejas con verduras')
  await lunch.getByLabel('Raciones').fill('2,4')
  await lunch.getByRole('button', { name: 'Añadir al menú' }).click()
  await expect(lunch).toBeHidden()
  expect(api.sent('PUT /api/meals/2026-12-01/dinner')).toEqual([
    { recipe_id: 2, title: '', servings: 1.2, note: '', prepared: false },
  ])
  expect(api.sent('PUT /api/meals/2026-12-01/lunch')).toEqual([
    { recipe_id: 2, title: '', servings: 2.4, note: '', prepared: false },
  ])
})

test('a planned meal keeps its servings whatever the person’s serving', async ({ page }) => {
  await mockApi(page, {
    'GET /api/profile': { ...profile, portion_factor: 1.2 },
    'GET /api/recipes': [lentils],
    'GET /api/meals': [
      meal(TODAY, 'lunch', { recipe_id: 2, recipe_name: lentils.name, servings: 2 }),
    ],
  })
  await page.goto('/comida')
  await page.getByRole('button', { name: 'Cambiar comida' }).first().click()
  const sheet = page.getByRole('dialog', { name: 'Comida del lunes' })
  await expect(sheet.getByLabel('Raciones')).toHaveValue('2')
})

test('a dish only for lunch is not proposed for dinner', async ({ page }) => {
  const lunchOnly = { ...lentils, id: 4, name: 'Garbanzos', meal_types: ['lunch'] }
  await mockApi(page, { 'GET /api/recipes': [porridge, lentils, lunchOnly] })
  await page.goto('/comida')
  const tuesday = page.getByRole('region', { name: 'Martes, 1 de diciembre' })
  await tuesday.getByRole('button', { name: /^Cena/ }).click()
  const suited = (slot: string) =>
    picker(page)
      .getByRole('region', { name: `Recetas de ${slot}` })
      .getByRole('button')
  await expect(suited('cena')).toHaveText([/Lentejas con verduras/])
  // The rest is still there to choose, after them.
  await expect(
    picker(page).getByRole('region', { name: 'Otras recetas' }).getByRole('button'),
  ).toHaveText([/Avena con fruta/, /Garbanzos/])
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await tuesday.getByRole('button', { name: /^Comida/ }).click()
  await expect(suited('comida')).toHaveText([/Lentejas con verduras/, /Garbanzos/])
})

/** Answers `GET /api/meals` with the meals of the week its `start` asks for. */
function mealsByWeek(weeks: Record<string, object[]>) {
  return (route: Route) => weeks[new URL(route.request().url()).searchParams.get('start')!] ?? []
}

const NEXT_MONDAY = '2026-12-07'

test('copies from two weeks back by default, or from another week, unprepared', async ({
  page,
}) => {
  const api = await mockApi(page, {
    'GET /api/meals': mealsByWeek({
      '2026-11-16': [
        meal('2026-11-16', 'lunch', { recipe_id: 2, recipe_name: 'Lentejas', prepared: true }),
        meal('2026-11-18', 'dinner', { id: 2, title: 'Cena fuera' }),
      ],
      '2026-11-23': [meal('2026-11-24', 'lunch', { id: 3, title: 'Sopa' })],
    }),
    'POST /api/meals/copy': { copied: 1 },
  })
  await page.goto('/comida')
  await openTool(page, 'Copiar de otra semana')
  const sheet = page.getByRole('dialog', { name: 'Copiar de otra semana' })
  await expect(sheet.getByText('Semana del 16 nov al 22 nov')).toBeVisible()
  await expect(sheet.getByLabel('Lunes')).toBeChecked()
  await expect(sheet.getByText('1 comida')).toHaveCount(2)
  await sheet.getByLabel('Miércoles').uncheck()
  await sheet.getByRole('button', { name: 'Copiar', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/meals/copy')).toEqual([
    { from_week: '2026-11-16', to_week: TODAY, days: [0, 1, 3, 4, 5, 6], replace: false },
  ])

  await openTool(page, 'Copiar de otra semana')
  await sheet.getByRole('button', { name: 'Una semana después' }).click()
  await expect(sheet.getByText('Semana del 23 nov al 29 nov')).toBeVisible()
  await sheet.getByRole('button', { name: 'Copiar', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/meals/copy')[1]).toEqual({
    from_week: '2026-11-23',
    to_week: TODAY,
    days: [0, 1, 2, 3, 4, 5, 6],
    replace: false,
  })
})

test('does not copy the week shown into itself, nor days with nothing planned', async ({
  page,
}) => {
  await mockApi(page)
  await page.goto('/comida')
  await openTool(page, 'Copiar de otra semana')
  const sheet = page.getByRole('dialog', { name: 'Copiar de otra semana' })
  await expect(sheet.getByText('No hay comidas que copiar en esos días.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Copiar', exact: true })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Una semana después' }).click()
  await sheet.getByRole('button', { name: 'Una semana después' }).click()
  await expect(sheet.getByText('Es la semana que estás viendo: elige otra.')).toBeVisible()
})

test('copies the chosen days to the next week, unprepared', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/meals': mealsByWeek({
      [TODAY]: [meal(TODAY, 'lunch', { title: 'Sopa', prepared: true })],
    }),
    'POST /api/meals/copy': { copied: 1 },
  })
  await page.goto('/comida')
  await openTool(page, 'Copiar a la semana siguiente')
  const sheet = page.getByRole('dialog', { name: 'Copiar a la semana siguiente' })
  await expect(sheet.getByText('A la semana del 7 dic al 13 dic.')).toBeVisible()
  for (const day of ['Sábado', 'Domingo']) await sheet.getByLabel(day).uncheck()
  await sheet.getByRole('button', { name: 'Copiar', exact: true }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('1 comida copiada.')).toBeVisible()
  expect(api.sent('POST /api/meals/copy')).toEqual([
    { from_week: TODAY, to_week: NEXT_MONDAY, days: [0, 1, 2, 3, 4], replace: false },
  ])
})

test('asks before overwriting planned meals; cancelling sends nothing', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/meals': mealsByWeek({
      [TODAY]: [
        meal(TODAY, 'lunch', { title: 'Sopa' }),
        meal('2026-12-02', 'dinner', { id: 2, title: 'Tortilla' }),
      ],
      [NEXT_MONDAY]: [
        meal(NEXT_MONDAY, 'lunch', { id: 3, title: 'Ya planificada' }),
        // Another slot: nothing would replace it.
        meal('2026-12-09', 'lunch', { id: 4, title: 'Otra' }),
      ],
    }),
    'POST /api/meals/copy': { copied: 2 },
  })
  await page.goto('/comida')
  await openTool(page, 'Copiar a la semana siguiente')
  const sheet = page.getByRole('dialog', { name: 'Copiar a la semana siguiente' })
  await sheet.getByRole('button', { name: 'Copiar', exact: true }).click()
  await expect(sheet.getByRole('alert')).toHaveText(
    'El lunes ya tiene comidas planificadas: las que coinciden se sustituirán.',
  )
  await sheet.getByRole('button', { name: 'Cancelar' }).click()
  await expect(sheet.getByRole('alert')).toBeHidden()
  expect(api.sent('POST /api/meals/copy')).toEqual([])

  await sheet.getByRole('button', { name: 'Copiar', exact: true }).click()
  await sheet.getByRole('button', { name: 'Sobrescribir' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/meals/copy')).toEqual([
    { from_week: TODAY, to_week: NEXT_MONDAY, days: [0, 1, 2, 3, 4, 5, 6], replace: true },
  ])
})

test('choosing another origin week drops a question asked about the last one', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/meals': mealsByWeek({
      [TODAY]: [meal(TODAY, 'lunch', { title: 'Sopa' })],
      '2026-11-16': [meal('2026-11-16', 'lunch', { id: 2, title: 'Lentejas' })],
    }),
  })
  await page.goto('/comida')
  await openTool(page, 'Copiar de otra semana')
  const sheet = page.getByRole('dialog', { name: 'Copiar de otra semana' })
  await sheet.getByRole('button', { name: 'Copiar', exact: true }).click()
  await expect(sheet.getByRole('alert')).toContainText('El lunes ya tiene comidas')
  await sheet.getByRole('button', { name: 'Una semana antes' }).click()
  await expect(sheet.getByRole('alert')).toBeHidden()
  await expect(sheet.getByRole('button', { name: 'Sobrescribir' })).toBeHidden()
  expect(api.sent('POST /api/meals/copy')).toEqual([])
})

const weekA = {
  id: 7,
  name: 'Semana A',
  meals: [
    {
      weekday: 0,
      slot: 'lunch',
      recipe_id: 2,
      recipe_name: 'Lentejas con verduras',
      title: '',
      servings: 2,
      note: '',
    },
    {
      weekday: 3,
      slot: 'dinner',
      recipe_id: null,
      recipe_name: null,
      title: 'Cena fuera',
      servings: 1,
      note: '',
    },
  ],
}

test('saves the week as a template, applies one and deletes it', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/meals': mealsByWeek({ [TODAY]: [meal(TODAY, 'dinner', { title: 'Sopa' })] }),
    'GET /api/menu-templates': [weekA],
    'POST /api/menu-templates': { ...weekA, id: 8, name: 'Semana B' },
    'POST /api/menu-templates/7/apply': { copied: 1 },
  })
  await page.goto('/comida')
  await openTool(page, 'Plantillas')
  const sheet = page.getByRole('dialog', { name: 'Plantillas' })
  const row = sheet.getByRole('listitem').filter({ hasText: 'Semana A' })
  await expect(row).toContainText('2 comidas')

  await sheet.getByLabel('Guardar esta semana como plantilla').fill(' Semana B ')
  await sheet.getByRole('button', { name: 'Guardar plantilla' }).click()
  await expect(sheet.getByText('Guardada como «Semana B».')).toBeVisible()
  expect(api.sent('POST /api/menu-templates')).toEqual([{ name: 'Semana B', week: TODAY }])

  await row.getByRole('button', { name: 'Aplicar' }).click()
  await expect(sheet.getByText('Aplicar «Semana A» a esta semana.')).toBeVisible()
  await sheet.getByLabel('Jueves').uncheck()
  await sheet.getByRole('button', { name: 'Aplicar', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/menu-templates/7/apply')).toEqual([
    { week: TODAY, days: [0, 1, 2, 4, 5, 6], replace: false },
  ])

  await openTool(page, 'Plantillas')
  await row.getByRole('button', { name: 'Eliminar' }).click()
  await row.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect.poll(() => api.sent('DELETE /api/menu-templates/7')).toHaveLength(1)
})

test('says so when a template name is taken, and when the week has nothing to save', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/meals': mealsByWeek({ [TODAY]: [meal(TODAY, 'dinner', { title: 'Sopa' })] }),
  })
  await page.route('**/api/menu-templates', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 409, json: { detail: 'Taken.' } })
      : route.fallback(),
  )
  await page.goto('/comida')
  await openTool(page, 'Plantillas')
  const sheet = page.getByRole('dialog', { name: 'Plantillas' })
  await expect(sheet.getByText(/Guarda una semana como plantilla/)).toBeVisible()
  await sheet.getByLabel('Guardar esta semana como plantilla').fill('Semana A')
  await sheet.getByRole('button', { name: 'Guardar plantilla' }).click()
  await expect(sheet.getByRole('alert')).toHaveText('Ya hay una plantilla con ese nombre.')

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Semana siguiente', exact: true }).click()
  await openTool(page, 'Plantillas')
  await expect(sheet.getByText('Esta semana no tiene comidas que guardar.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Guardar plantilla' })).toBeDisabled()
})

const stew = {
  ...lentils,
  steps: 'Sofreír la verdura\nCocer las lentejas 20 minutos\nServir',
}

/** Records what the page asks of the Screen Wake Lock API, which the test browser lacks. */
async function stubWakeLock(page: Page) {
  // A script as text: the tests are not typed for the browser's globals. `held` is how many locks
  // are held right now (React's development mode mounts twice: one of them is let go at once).
  await page.addInitScript(`
    window.wakeLockLog = { held: 0 }
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: (type) => {
          if (type !== 'screen') return Promise.reject(new Error('unexpected'))
          window.wakeLockLog.held += 1
          let open = true
          return Promise.resolve({
            release: () => {
              if (open) window.wakeLockLog.held -= 1
              open = false
              return Promise.resolve()
            },
          })
        },
      },
    })
  `)
}
const wakeLockHeld = (page: Page) => page.evaluate<number>('window.wakeLockLog.held')

async function openCooking(page: Page) {
  await page.goto('/comida')
  await page.getByRole('button', { name: 'Cambiar comida' }).first().click()
  await page
    .getByRole('dialog', { name: 'Comida del lunes' })
    .getByRole('button', { name: 'Cocinar' })
    .click()
  return page.getByRole('dialog', { name: 'Lentejas con verduras' })
}

const planned = (fields: object = {}) =>
  meal(TODAY, 'lunch', {
    recipe_id: 2,
    recipe_name: 'Lentejas con verduras',
    servings: 2,
    ...fields,
  })

test('cooking mode shows the ingredients for the servings, then the steps one by one', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/recipes': [porridge, stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await expect(cooking.getByText('Para 2 raciones, 40 min')).toBeVisible()
  // 90 g for one serving, two servings planned.
  await expect(cooking.getByRole('listitem')).toHaveText(['Lentejas180 g', 'Salal gusto'])

  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 1 de 3')).toBeVisible()
  await expect(cooking.getByText('Sofreír la verdura')).toBeVisible()
  await expect(cooking.getByText('Cocer las lentejas')).toBeHidden()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 2 de 3')).toBeVisible()
  await cooking.getByRole('button', { name: 'Anterior' }).click()
  await expect(cooking.getByText('Paso 1 de 3')).toBeVisible()
  await cooking.getByRole('button', { name: 'Anterior' }).click()
  await cooking.getByRole('button', { name: 'Volver' }).click()
  await expect(page.getByRole('dialog', { name: 'Comida del lunes' })).toBeVisible()
})

test('cooking mode says how to stretch the recipe with what is at home', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [
      {
        ...stew,
        stretch: [
          { name: 'Arroz', quantity: 40, unit: 'g' },
          { name: 'Huevo', quantity: 1, unit: 'ud' },
          { name: 'Pan', quantity: null, unit: '' },
        ],
      },
    ],
    'GET /api/meals': [planned()],
    'GET /api/pantry': [
      { id: 1, name: 'arroz', quantity: 500, unit: 'g', note: '', updated_at: NOW_ISO },
      { id: 2, name: 'Pan', quantity: null, unit: '', note: '', updated_at: NOW_ISO },
    ],
  })
  const cooking = await openCooking(page)
  const stretch = cooking.getByRole('region', { name: 'Si se queda corta' })
  await expect(stretch).toContainText('Por cada ración más, añade:')
  // Amounts for one more serving, not multiplied by the servings planned.
  await expect(stretch.getByRole('listitem')).toHaveText([
    'Arroz40 gEn la despensa: 500 g',
    'Huevo1 udNo hay en la despensa',
    'Panal gustoHay en la despensa',
  ])
})

test('a recipe with nothing to stretch it with does not mention it', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await expect(cooking.getByText('Lentejas180 g')).toBeVisible()
  await expect(cooking.getByText('Si se queda corta')).toHaveCount(0)
})

test('a step never shows an amount the recipe does not have', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [{ ...stew, steps: 'Echar la sal\nRemover' }],
    'GET /api/meals': [planned({ servings: 3 })],
  })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  // The step is the line as written: no quantity added, none multiplied.
  await expect(cooking.getByText('Echar la sal', { exact: true })).toBeVisible()
  // The salt it names has no quantity in the recipe: it gets none here either.
  await expect(
    cooking.getByRole('list', { name: 'Ingredientes de este paso' }).getByRole('listitem'),
  ).toHaveText(['Salal gusto'])
  // The only number in sight is the step's: the lentils' amount waits folded in the whole list.
  await expect(cooking.getByText(/\d/).filter({ visible: true })).toHaveText('Paso 1 de 2')
})

test('a recipe without steps shows its ingredients and says so', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [{ ...lentils, steps: '' }],
    'GET /api/meals': [planned()],
  })
  const cooking = await openCooking(page)
  await expect(cooking.getByRole('listitem')).toHaveText(['Lentejas180 g', 'Salal gusto'])
  await expect(cooking.getByText('Esta receta no tiene pasos apuntados.')).toBeVisible()
  await cooking.getByRole('button', { name: 'Terminar' }).click()
  await expect(cooking.getByText('¿Marcar como preparada?')).toBeVisible()
})

test('cooking mode keeps the screen on and lets go when closed', async ({ page }) => {
  await stubWakeLock(page)
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await expect.poll(() => wakeLockHeld(page)).toBe(1)
  await cooking.getByRole('button', { name: 'Volver' }).click()
  await expect.poll(() => wakeLockHeld(page)).toBe(0)
})

test('cooking mode works when the browser has no wake lock', async ({ page }) => {
  await page.addInitScript(`
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: () => Promise.reject(new Error('refused')) },
    })
  `)
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 1 de 3')).toBeVisible()
})

test('a step with minutes offers a timer that follows the real clock', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByRole('button', { name: /Temporizador/ })).toHaveCount(0)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Temporizador de 20 min' }).click()
  await expect(cooking.getByRole('timer')).toHaveText('20:00')
  // The page was in the background for 5 minutes: only the clock knows.
  await page.clock.setFixedTime(new Date(NOW.getTime() + 5 * 60_000))
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await expect(cooking.getByRole('timer')).toHaveText('15:00')
  await page.clock.setFixedTime(new Date(NOW.getTime() + 21 * 60_000))
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
  await expect(cooking.getByText('Tiempo cumplido')).toBeVisible()
})

test('cooking mode always says which step it is on, with a bar of the steps', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  const progress = cooking.getByRole('progressbar', { name: 'Avance de la receta' })
  await expect(progress).toHaveAttribute('aria-valuetext', 'Antes de empezar')
  await expect(progress).toHaveAttribute('aria-valuenow', '0')
  await expect(progress).toHaveAttribute('aria-valuemax', '3')
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 2 de 3')).toBeVisible()
  await expect(progress).toHaveAttribute('aria-valuetext', 'Paso 2 de 3')
  await expect(progress).toHaveAttribute('aria-valuenow', '2')
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Terminar' }).click()
  await expect(progress).toHaveAttribute('aria-valuetext', 'Todos los pasos hechos')
  await expect(progress).toHaveAttribute('aria-valuenow', '3')
})

test('a recipe without steps has no bar of steps', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [{ ...lentils, steps: '' }],
    'GET /api/meals': [planned()],
  })
  const cooking = await openCooking(page)
  await expect(cooking.getByText('Esta receta no tiene pasos apuntados.')).toBeVisible()
  await expect(cooking.getByRole('progressbar')).toHaveCount(0)
})

test('a step shows the ingredients it names, for the servings, and nothing when it names none', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/recipes': [
      {
        ...stew,
        ingredients: [...stew.ingredients, { name: 'Zanahoria', quantity: 0.5, unit: '' }],
        steps: 'Pelar las zanahorias\nCocer las lentejas con sal 20 minutos\nServir',
      },
    ],
    'GET /api/meals': [planned({ servings: 3 })],
  })
  const cooking = await openCooking(page)
  const named = cooking.getByRole('list', { name: 'Ingredientes de este paso' })
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  // 0,5 for one serving, three planned.
  await expect(named.getByRole('listitem')).toHaveText(['Zanahoria1,5'])
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  // In the order of the recipe; an ingredient without a quantity gets none.
  await expect(named.getByRole('listitem')).toHaveText(['Lentejas270 g', 'Salal gusto'])
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Servir', { exact: true })).toBeVisible()
  await expect(named).toHaveCount(0)
})

test('the whole list of ingredients unfolds in any step without leaving it', async ({ page }) => {
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  const all = cooking.getByRole('list', { name: 'Todos los ingredientes' })
  const fold = cooking.getByRole('button', { name: 'Todos los ingredientes' })
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await expect(all).toBeHidden()
  await fold.click()
  await expect(fold).toHaveAttribute('aria-expanded', 'true')
  await expect(all.getByRole('listitem')).toHaveText(['Lentejas180 g', 'Salal gusto'])
  // Still in the step.
  await expect(cooking.getByText('Paso 1 de 3')).toBeVisible()
  await expect(cooking.getByText('Sofreír la verdura')).toBeVisible()
  await fold.click()
  await expect(all).toBeHidden()
  // The next step starts with it folded.
  await fold.click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 2 de 3')).toBeVisible()
  await expect(all).toBeHidden()
})

test('a recipe without ingredients offers no list in its steps', async ({ page }) => {
  await mockApi(page, {
    'GET /api/recipes': [{ ...stew, ingredients: [] }],
    'GET /api/meals': [planned()],
  })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 1 de 3')).toBeVisible()
  await expect(cooking.getByRole('button', { name: 'Todos los ingredientes' })).toHaveCount(0)
})

/** Records the sounds and buzzes the page asks for, which a test cannot hear. */
async function stubChime(page: Page) {
  await page.addInitScript(`
    window.chimeLog = { notes: 0, buzzes: 0 }
    const param = { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} }
    const node = () => ({
      frequency: param,
      gain: param,
      connect: (next) => next,
      start: () => { window.chimeLog.notes += 1 },
      stop() {},
    })
    window.AudioContext = class {
      currentTime = 0
      destination = {}
      createOscillator = node
      createGain = node
      resume = () => Promise.resolve()
      close = () => Promise.resolve()
    }
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: () => { window.chimeLog.buzzes += 1; return true },
    })
  `)
}
const chimeLog = (page: Page) => page.evaluate<{ notes: number; buzzes: number }>('window.chimeLog')

async function passTime(page: Page, minutes: number) {
  await page.clock.setFixedTime(new Date(NOW.getTime() + minutes * 60_000))
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
}

test('a running timer is seen from any other step, with what it has left', async ({ page }) => {
  await stubChime(page)
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  const others = cooking.getByRole('list', { name: 'Temporizadores en marcha' })
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Temporizador de 20 min' }).click()
  // In its own step it is drawn once, in the step.
  await expect(cooking.getByRole('timer')).toHaveCount(1)
  await expect(others).toHaveCount(0)

  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Paso 3 de 3')).toBeVisible()
  await expect(others.getByRole('timer', { name: 'Paso 2: quedan 20:00' })).toBeVisible()
  await passTime(page, 5)
  await expect(others.getByRole('timer', { name: 'Paso 2: quedan 15:00' })).toBeVisible()
  // On the first page and on the last one too.
  await cooking.getByRole('button', { name: 'Terminar' }).click()
  await expect(cooking.getByText('¿Marcar como preparada?')).toBeVisible()
  await expect(others.getByRole('timer')).toHaveText('Paso 215:00')
  expect(await chimeLog(page)).toEqual({ notes: 0, buzzes: 0 })
})

test('a timer that ends says so in whatever step is on screen, once, with a sound', async ({
  page,
}) => {
  await stubChime(page)
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Temporizador de 20 min' }).click()
  await cooking.getByRole('button', { name: 'Anterior' }).click()
  await expect(cooking.getByText('Paso 1 de 3')).toBeVisible()

  await passTime(page, 21)
  await expect(cooking.getByRole('alert')).toHaveText('Paso 2: tiempo cumplido')
  await expect.poll(() => chimeLog(page)).toEqual({ notes: 3, buzzes: 1 })
  // Still in the step that was on screen, and it rings only once.
  await expect(cooking.getByText('Sofreír la verdura')).toBeVisible()
  await passTime(page, 25)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByText('Tiempo cumplido')).toBeVisible()
  await cooking.getByRole('button', { name: 'Anterior' }).click()
  expect(await chimeLog(page)).toEqual({ notes: 3, buzzes: 1 })

  await cooking.getByRole('button', { name: 'Quitar el temporizador del paso 2' }).click()
  await expect(cooking.getByRole('alert')).toHaveCount(0)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await expect(cooking.getByRole('button', { name: 'Temporizador de 20 min' })).toBeVisible()
})

test('a timer ends without a sound where the browser has none', async ({ page }) => {
  await page.addInitScript(`
    delete window.AudioContext
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: undefined })
  `)
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Temporizador de 20 min' }).click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await passTime(page, 21)
  await expect(cooking.getByRole('alert')).toHaveText('Paso 2: tiempo cumplido')
})

test('finishing offers to mark the meal as prepared; accepting saves it', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [planned({ note: 'Con arroz' })],
  })
  const cooking = await openCooking(page)
  for (let step = 0; step < 4; step++) {
    await cooking.getByRole('button', { name: /Siguiente|Terminar/ }).click()
  }
  await expect(cooking.getByLabel('Esta comida')).toBeChecked()
  await cooking.getByRole('button', { name: 'Marcar' }).click()
  await expect
    .poll(() => api.sent('PUT /api/meals/*/*'))
    .toEqual([{ recipe_id: 2, title: '', servings: 2, note: 'Con arroz', prepared: true }])
  // Marked, the recipe closes and the pantry is offered (e2e/pantry.spec.ts), nothing more.
  await expect(cooking).toBeHidden()
  await expect(page.getByRole('dialog', { name: '¿Descontar de la despensa?' })).toBeVisible()
})

test('declining at the end changes nothing', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  for (let step = 0; step < 4; step++) {
    await cooking.getByRole('button', { name: /Siguiente|Terminar/ }).click()
  }
  await cooking.getByRole('button', { name: 'Ahora no' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(api.sent('PUT /api/meals/*/*')).toHaveLength(0)
})

test('a pot cooked for several days also offers the following meals', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [
      planned(),
      meal('2026-12-01', 'lunch', { id: 2, recipe_id: 2, recipe_name: stew.name, servings: 1 }),
      meal('2026-12-02', 'lunch', {
        id: 3,
        recipe_id: 2,
        recipe_name: stew.name,
        prepared: true,
      }),
    ],
  })
  const cooking = await openCooking(page)
  for (let step = 0; step < 4; step++) {
    await cooking.getByRole('button', { name: /Siguiente|Terminar/ }).click()
  }
  await expect(cooking.getByLabel('Comida del martes')).not.toBeChecked()
  await expect(cooking.getByLabel('Comida del miércoles')).toHaveCount(0)
  await cooking.getByLabel('Comida del martes').check()
  await cooking.getByRole('button', { name: 'Marcar' }).click()
  await expect.poll(() => api.sent('PUT /api/meals/*/*').length).toBe(2)
  expect(api.sent('PUT /api/meals/2026-12-01/lunch')).toEqual([
    { recipe_id: 2, title: '', servings: 1, note: '', prepared: true },
  ])
})

test('cooking mode has big touch targets and fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  async function measure() {
    for (const button of await cooking.getByRole('button').all()) {
      expect((await button.boundingBox())?.height).toBeGreaterThanOrEqual(40)
    }
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
      375,
    )
  }
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await cooking.getByRole('button', { name: 'Temporizador de 20 min' }).click()
  await cooking.getByRole('button', { name: 'Todos los ingredientes' }).click()
  await measure()
  // With a timer of another step above, which is over.
  await cooking.getByRole('button', { name: 'Siguiente' }).click()
  await passTime(page, 21)
  await expect(cooking.getByRole('alert')).toBeVisible()
  await measure()
})

test('the buttons of cooking mode stay in their place from step to step', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, { 'GET /api/recipes': [stew], 'GET /api/meals': [planned()] })
  const cooking = await openCooking(page)
  const next = cooking.getByRole('button', { name: /Siguiente|Terminar/ })
  await next.click()
  const place = (await next.boundingBox())?.y
  await next.click()
  expect((await next.boundingBox())?.y).toBe(place)
  await next.click()
  expect((await next.boundingBox())?.y).toBe(place)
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
    'GET /api/shopping/*': record({
      week_start: '2026-12-07',
      lines: [],
      extras: [],
      sections: [],
      groups: [],
    }),
  })
  await page.goto('/comida')
  await page.getByRole('button', { name: 'Semana siguiente', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 7 dic al 13 dic' })).toBeVisible()
  await expect.poll(() => requested).toContain('/api/meals?start=2026-12-07&end=2026-12-13')

  // The app asks for this week's list once on entering, to have it without a connection
  // (src/offline/warmup.ts). What matters here is what the tab asks for when it opens.
  await expect.poll(() => requested).toContain(`/api/shopping/${TODAY}`)
  const before = requested.length
  await page.getByRole('tab', { name: 'Compra' }).click()
  await expect(page.getByRole('heading', { name: 'Semana del 7 dic al 13 dic' })).toBeVisible()
  await expect(page).toHaveURL(/semana=2026-12-07/)
  await expect.poll(() => requested.slice(before)).toContain('/api/shopping/2026-12-07')
  expect(requested.slice(before)).not.toContain(`/api/shopping/${TODAY}`)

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

  // Folded, with how many there are; a tap unfolds it.
  await expect(page.getByRole('heading', { name: 'Ya en casa' })).toBeVisible()
  await expect(page.getByText('Sal', { exact: true })).toBeHidden()
  await page.getByText('1 cosa que ya tienes').click()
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

test('shows what to buy by section, in the order of the route, without a section last', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await expect(page.getByRole('heading', { level: 3 })).toHaveText([
    'Fruta y verdura',
    'Sin sección',
  ])
  // Each line says its section.
  await expect(
    page.getByRole('button', { name: 'Sección de Zanahoria: Fruta y verdura' }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sección de Lentejas: Sin sección' })).toBeVisible()
})

test('files a line under a section from the line itself', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('button', { name: 'Sección de Lentejas: Sin sección' }).click()
  const sheet = page.getByRole('dialog', { name: 'Sección de Lentejas' })
  await expect(sheet.getByRole('button', { name: 'Sin sección' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await sheet.getByRole('button', { name: 'Despensa' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/shopping-sections/assignments')).toEqual([
    { name: 'Lentejas', section_id: 3 },
  ])
})

test('adds, renames, moves and deletes the sections of the supermarket', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('button', { name: 'Secciones' }).click()
  const sheet = page.getByRole('dialog', { name: 'Secciones del súper' })

  await sheet.getByLabel('Nueva sección').fill('Mercado')
  await sheet.getByLabel('Nueva sección').press('Enter')
  await expect.poll(() => api.sent('POST /api/shopping-sections')).toEqual([{ name: 'Mercado' }])

  const name = sheet.getByLabel('Nombre de la sección Despensa')
  await name.fill('Despensa seca')
  await name.press('Enter')
  await expect
    .poll(() => api.sent('PUT /api/shopping-sections/3'))
    .toEqual([{ name: 'Despensa seca' }])

  // The first cannot go up nor the last down.
  await expect(sheet.getByRole('button', { name: 'Subir Fruta y verdura' })).toBeDisabled()
  await expect(sheet.getByRole('button', { name: 'Bajar Despensa' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Bajar Fruta y verdura' }).click()
  await expect
    .poll(() => api.sent('PUT /api/shopping-sections/order'))
    .toEqual([{ ids: [2, 1, 3] }])

  // Deleting asks first: it forgets what was filed under the section.
  await sheet.getByRole('button', { name: 'Borrar Lácteos y huevos' }).click()
  expect(api.sent('DELETE /api/shopping-sections/2')).toEqual([])
  await sheet.getByRole('button', { name: 'Sí, borrar' }).click()
  await expect.poll(() => api.sent('DELETE /api/shopping-sections/2')).toHaveLength(1)
})

// Walking the shop and sharing the list ---------------------------------------------------------

const walk = {
  ...shopping,
  lines: [
    line('Ajo', { key: 'ajo|', unit: '', to_buy: 2, section_id: 1 }),
    line('Berza', { key: 'berza|', unit: '', to_buy: 1, section_id: 1, checked: true }),
    lentils_,
    line('Sal', { key: 'sal|', unit: '', covered: true }),
    line('Pimentón', { key: 'pimentón|', unit: '', covered: true }),
  ],
  extras: [
    { id: 7, name: 'Limones', checked: false, section_id: 1 },
    { id: 8, name: 'Pilas', checked: false, section_id: null },
  ],
  groups: [
    {
      section_id: 1,
      name: 'Fruta y verdura',
      // As the API gives them: what is bought last.
      lines: [
        line('Ajo', { key: 'ajo|', unit: '', to_buy: 2, section_id: 1 }),
        line('Berza', { key: 'berza|', unit: '', to_buy: 1, section_id: 1, checked: true }),
      ],
      extras: [{ id: 7, name: 'Limones', checked: false, section_id: 1 }],
    },
    { section_id: null, name: 'Sin sección', lines: [lentils_], extras: [] },
  ],
}

test('walks a section with what is bought at its end, and things of your own inside it', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/shopping/*': walk })
  await page.goto('/comida?v=compra')
  // Ajo and Limones are still to buy; Berza is bought and goes last in its section. Pilas has
  // no section and stays in «Otras cosas».
  await expect(page.getByRole('checkbox', { name: 'Pilas' })).toBeVisible()
  const names = await page
    .getByRole('checkbox')
    .evaluateAll((ticks) => ticks.map((tick) => tick.getAttribute('aria-label')))
  expect(names).toEqual(['Ajo', 'Limones', 'Berza', 'Lentejas', 'Pilas'])
  await expect(page.getByRole('heading', { name: 'Otras cosas' })).toBeVisible()
})

test('shows how much is bought as a bar, without what is at home', async ({ page }) => {
  await mockApi(page, { 'GET /api/shopping/*': walk })
  await page.goto('/comida?v=compra')
  // Ajo, Berza, Lentejas, Limones and Pilas: 1 bought of 5. Sal and Pimentón are at home.
  await expect(page.getByText('1 de 5 comprado')).toBeVisible()
  const bar = page.getByRole('meter', { name: 'Comprado de la lista' })
  await expect(bar).toHaveAttribute('aria-valuenow', '1')
  await expect(bar).toHaveAttribute('aria-valuemax', '5')
  await expect(page.getByText('2 cosas que ya tienes')).toBeVisible()
})

const sharedText = [
  'Lista de la compra (semana del 30 nov al 6 dic)',
  'Fruta y verdura\n- Ajo: 2\n- Limones',
  'Sin sección\n- Lentejas: 80 g',
  'Otras cosas\n- Pilas',
].join('\n\n')

test('shares what is left to buy with the system share', async ({ page }) => {
  await page.addInitScript(() => {
    const shared: unknown[] = []
    ;(globalThis as unknown as { shared: unknown[] }).shared = shared
    Object.defineProperty(navigator, 'share', {
      value: (data: unknown) => {
        shared.push(data)
        return Promise.resolve()
      },
    })
  })
  await mockApi(page, { 'GET /api/shopping/*': walk })
  await page.goto('/comida?v=compra')
  await page.getByRole('button', { name: 'Compartir lista' }).click()
  const shared = await page.evaluate(
    () => (globalThis as unknown as { shared: { text: string }[] }).shared,
  )
  expect(shared.map((data) => data.text.replace(/\u00a0/g, ' '))).toEqual([sharedText])
})

test('copies the list when the system cannot share it', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined })
    const copied: string[] = []
    ;(globalThis as unknown as { copied: string[] }).copied = copied
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: (text: string) => (copied.push(text), Promise.resolve()) },
    })
  })
  void context
  await mockApi(page, { 'GET /api/shopping/*': walk })
  await page.goto('/comida?v=compra')
  await page.getByRole('button', { name: 'Compartir lista' }).click()
  await expect(page.getByText('Lista copiada. Pégala donde quieras.')).toBeVisible()
  const copied = await page.evaluate(() => (globalThis as unknown as { copied: string[] }).copied)
  expect(copied.map((text) => text.replace(/\u00a0/g, ' '))).toEqual([sharedText])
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
      emoji: '',
      meal_types: ['lunch', 'dinner'],
      minutes: 40,
      steps: 'Cocer las lentejas\nSofreír la verdura',
      notes: '',
      ingredients: [{ name: 'Lentejas', quantity: 90, unit: 'g' }],
      stretch: [],
    },
  ])
})

test('writes how to stretch a recipe when it falls short', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/comida?v=recetas')
  await page.getByRole('button', { name: 'Nueva receta' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva receta' })
  await sheet.getByLabel('Nombre').fill('Lentejas')
  await expect(sheet.getByRole('group', { name: 'Si se queda corta' })).toContainText(
    'No va a la lista de la compra.',
  )
  await sheet.getByRole('button', { name: 'Añadir algo para ampliarla' }).click()
  await sheet.getByLabel('Añadido 1', { exact: true }).fill('Arroz')
  await sheet.getByLabel('Cantidad del añadido 1').fill('40')
  await sheet.getByLabel('Unidad del añadido 1').fill('g')
  await sheet.getByRole('button', { name: 'Añadir algo para ampliarla' }).click()
  await sheet.getByLabel('Añadido 2', { exact: true }).fill('Pan')
  await sheet.getByRole('button', { name: 'Añadir receta' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/recipes')).toEqual([
    expect.objectContaining({
      name: 'Lentejas',
      stretch: [
        { name: 'Arroz', quantity: 40, unit: 'g' },
        { name: 'Pan', quantity: null, unit: '' },
      ],
    }),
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
  // The recipe opens to read; its form is behind «Editar».
  await page.getByRole('dialog').getByRole('button', { name: 'Editar' }).click()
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
      emoji: '',
      meal_types: ['lunch', 'dinner'],
      minutes: 40,
      steps: 'Cocer las lentejas\nSofreír la verdura',
      notes: '',
      ingredients: [
        { name: 'Lentejas', quantity: 90, unit: 'g' },
        { name: 'Zanahoria', quantity: 0.5, unit: '' },
      ],
      stretch: [],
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
