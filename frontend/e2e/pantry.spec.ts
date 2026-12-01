// The living pantry (issue 11): what is bought is offered to the pantry, what is cooked is
// offered to come off it, and the pantry can be reviewed. Nothing changes without a yes.
import { expect, test, type Page } from '@playwright/test'

import { mockApi, NOW, TODAY } from './api.ts'

const NOW_ISO = NOW.toISOString()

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
    section_id: null,
    ...fields,
  }
}

const lentils = line('Lentejas', { needed: 180, in_pantry: 100, to_buy: 80 })
const parsley = line('Perejil', { key: 'perejil|', unit: '' })
const carrot = line('Zanahoria', {
  key: 'zanahoria|ud',
  unit: 'ud',
  needed: 2,
  to_buy: 2,
  checked: true,
})

const shopping = {
  week_start: TODAY,
  lines: [lentils, parsley, carrot],
  extras: [],
  sections: [],
  groups: [
    { section_id: null, name: 'Sin sección', lines: [lentils, parsley, carrot], extras: [] },
  ],
}

const offer = (page: Page) => page.getByRole('dialog', { name: '¿Sumar a la despensa?' })

test('ticking a bought line offers to add it to the pantry in its own unit', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  const sheet = offer(page)
  await expect(sheet.getByLabel('Cantidad comprada')).toHaveValue('80')
  await expect(sheet.getByText('g', { exact: true })).toBeVisible()
  expect(api.sent('POST /api/pantry/restock')).toEqual([])
  await sheet.getByRole('button', { name: 'Sumar a la despensa' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/pantry/restock')).toEqual([
    { name: 'Lentejas', unit: 'g', quantity: 80 },
  ])
})

test('the amount offered can be what was really bought, in the same unit', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await offer(page).getByLabel('Cantidad comprada').fill('1000')
  await offer(page).getByRole('button', { name: 'Sumar a la despensa' }).click()
  await expect(offer(page)).toBeHidden()
  expect(api.sent('POST /api/pantry/restock')).toEqual([
    { name: 'Lentejas', unit: 'g', quantity: 1000 },
  ])
})

test('declining the offer changes nothing in the pantry', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('checkbox', { name: 'Lentejas' }).check()
  await offer(page).getByRole('button', { name: 'Ahora no' }).click()
  await expect(offer(page)).toBeHidden()
  // The tick is saved; the pantry is not touched.
  expect(api.sent(`PUT /api/shopping/${TODAY}/checks`)).toEqual([
    { key: 'lentejas|g', checked: true },
  ])
  expect(api.sent('POST /api/pantry/restock')).toEqual([])
  expect(api.sent('PUT /api/pantry/*')).toEqual([])
})

test('unticking a line offers nothing', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('checkbox', { name: 'Zanahoria' }).uncheck()
  await expect
    .poll(() => api.sent(`PUT /api/shopping/${TODAY}/checks`))
    .toEqual([{ key: 'zanahoria|ud', checked: false }])
  await expect(offer(page)).toHaveCount(0)
  expect(api.sent('POST /api/pantry/restock')).toEqual([])
})

test('a line without an amount is added as "there is some", never with a made-up one', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/shopping/*': shopping })
  await page.goto('/comida?v=compra')
  await page.getByRole('checkbox', { name: 'Perejil' }).check()
  await expect(offer(page).getByLabel('Cantidad comprada')).toHaveCount(0)
  await expect(offer(page).getByText(/sin cantidad/)).toBeVisible()
  await offer(page).getByRole('button', { name: 'Sumar a la despensa' }).click()
  await expect(offer(page)).toBeHidden()
  expect(api.sent('POST /api/pantry/restock')).toEqual([
    { name: 'Perejil', unit: '', quantity: null },
  ])
})

// Cooking ---------------------------------------------------------------------------------------

const stew = {
  id: 2,
  name: 'Lentejas con verduras',
  meal_types: ['lunch'],
  minutes: 40,
  steps: 'Cocer las lentejas',
  notes: '',
  ingredients: [
    { name: 'Lentejas', quantity: 80, unit: 'g' },
    { name: 'Leche', quantity: 50, unit: 'ml' },
  ],
}

function planned(fields: object = {}) {
  return {
    id: 7,
    day: TODAY,
    slot: 'lunch',
    recipe_id: 2,
    recipe_name: stew.name,
    title: '',
    servings: 2,
    note: '',
    prepared: false,
    ...fields,
  }
}

const uses = {
  uses: [
    {
      name: 'Lentejas',
      unit: 'g',
      quantity: 160,
      in_pantry: 500,
      left: 340,
      status: 'used',
      recipes: [stew.name],
    },
    {
      name: 'Leche',
      unit: 'ml',
      quantity: 100,
      in_pantry: null,
      left: null,
      status: 'other_unit',
      recipes: [stew.name],
    },
  ],
}

const cookedOffer = (page: Page) => page.getByRole('dialog', { name: '¿Descontar de la despensa?' })

async function markPrepared(page: Page) {
  await page.goto('/comida')
  await page
    .getByRole('button', { name: /^Comida.*Lentejas con verduras/ })
    .first()
    .click()
  const sheet = page.getByRole('dialog', { name: 'Comida del lunes' })
  await sheet.getByLabel('Ya está preparado').check()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
}

test('marking a meal prepared offers to take its ingredients from the pantry', async ({ page }) => {
  let asked = ''
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [planned()],
    'PUT /api/meals/*/*': planned({ prepared: true }),
    'GET /api/pantry/use': (route: { request: () => { url: () => string } }) => {
      asked = new URL(route.request().url()).search
      return uses
    },
  })
  await markPrepared(page)
  const sheet = cookedOffer(page)
  // What is taken, in the same unit, and what is left as it is, with why.
  const taken = sheet.getByRole('region', { name: 'Se descuenta' })
  await expect(taken.getByText('Lentejas')).toBeVisible()
  await expect(taken.getByText('160 g; quedarán 340 g')).toBeVisible()
  const untouched = sheet.getByRole('region', { name: 'No se toca' })
  await expect(untouched.getByText('Leche')).toBeVisible()
  await expect(untouched.getByText('En la despensa en otra unidad: no se convierte')).toBeVisible()
  expect(asked).toBe('?meal_id=7')
  expect(api.sent('POST /api/pantry/use')).toEqual([])

  await sheet.getByRole('button', { name: 'Descontar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/pantry/use')).toEqual([{ meal_ids: [7] }])
})

test('declining to take from the pantry changes nothing', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [planned()],
    'GET /api/pantry/use': uses,
  })
  await markPrepared(page)
  await cookedOffer(page).getByRole('button', { name: 'Ahora no' }).click()
  await expect(cookedOffer(page)).toBeHidden()
  expect(api.sent('PUT /api/meals/*/*')).toHaveLength(1)
  expect(api.sent('POST /api/pantry/use')).toEqual([])
})

test('unmarking a prepared meal offers nothing', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [planned({ prepared: true })],
    'GET /api/pantry/use': uses,
  })
  await page.goto('/comida')
  await page
    .getByRole('button', { name: /^Comida.*Lentejas con verduras/ })
    .first()
    .click()
  const sheet = page.getByRole('dialog', { name: 'Comida del lunes' })
  await sheet.getByLabel('Ya está preparado').uncheck()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  await expect(cookedOffer(page)).toHaveCount(0)
  expect(api.sent('POST /api/pantry/use')).toEqual([])
})

test('finishing cooking several meals offers to take what all of them used', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [planned(), planned({ id: 8, day: '2026-12-01' })],
    'GET /api/pantry/use': uses,
  })
  await page.goto('/comida')
  await page
    .getByRole('button', { name: /^Comida.*Lentejas con verduras/ })
    .first()
    .click()
  await page
    .getByRole('dialog', { name: 'Comida del lunes' })
    .getByRole('button', { name: 'Cocinar' })
    .click()
  const cooking = page.getByRole('dialog', { name: stew.name })
  for (let step = 0; step < 2; step++) {
    await cooking.getByRole('button', { name: /Siguiente|Terminar/ }).click()
  }
  await cooking.getByLabel('Comida del martes').check()
  await cooking.getByRole('button', { name: 'Marcar' }).click()
  await cookedOffer(page).getByRole('button', { name: 'Descontar' }).click()
  await expect(cookedOffer(page)).toBeHidden()
  expect(api.sent('POST /api/pantry/use')).toEqual([{ meal_ids: [7, 8] }])
})

test('says when nothing can be taken, and offers only to close', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/recipes': [stew],
    'GET /api/meals': [planned()],
    'GET /api/pantry/use': { uses: [{ ...uses.uses[1] }] },
  })
  await markPrepared(page)
  await expect(cookedOffer(page).getByText(/Nada que descontar/)).toBeVisible()
  await expect(cookedOffer(page).getByRole('button', { name: 'Descontar' })).toHaveCount(0)
  // The sheet's own close button is also "Cerrar": this is the one at the end of the offer.
  await cookedOffer(page).getByText('Cerrar', { exact: true }).click()
  await expect(cookedOffer(page)).toBeHidden()
  expect(api.sent('POST /api/pantry/use')).toEqual([])
})

// Review ----------------------------------------------------------------------------------------

const pantry = [
  { id: 2, name: 'Aceite de oliva', quantity: null, unit: '', note: '', updated_at: NOW_ISO },
  { id: 1, name: 'Arroz', quantity: 500, unit: 'g', note: '', updated_at: NOW_ISO },
  { id: 3, name: 'Leche', quantity: 2, unit: 'l', note: '', updated_at: NOW_ISO },
]

test('shows when the pantry was last reviewed', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/pantry': pantry,
    'GET /api/pantry/review': { reviewed_at: '2026-11-28T18:00:00+01:00' },
  })
  await page.goto('/comida?v=despensa')
  await expect(page.getByText('Revisada por última vez el 28 nov.')).toBeVisible()
  api.answer('GET /api/pantry/review', { reviewed_at: null })
  await page.reload()
  await expect(page.getByText('Todavía no la has revisado.')).toBeVisible()
})

test('reviews the pantry: fixes amounts, drops what ran out, and saves the day', async ({
  page,
}) => {
  const api = await mockApi(page, { 'GET /api/pantry': pantry })
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: 'Revisar despensa' }).click()
  const sheet = page.getByRole('dialog', { name: 'Revisar despensa' })
  await expect(sheet.getByLabel('Cantidad de Arroz')).toHaveValue('500')
  await expect(sheet.getByLabel('Cantidad de Aceite de oliva')).toHaveValue('')
  await sheet.getByLabel('Cantidad de Arroz').fill('200')
  await sheet.getByLabel('Leche: se ha acabado').check()
  expect(api.sent('PUT /api/pantry/review')).toEqual([])
  api.answer('GET /api/pantry/review', { reviewed_at: NOW_ISO })
  await sheet.getByRole('button', { name: 'Guardar revisión' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/pantry/review')).toEqual([
    {
      items: [
        { id: 2, quantity: null },
        { id: 1, quantity: 200 },
      ],
      removed: [3],
    },
  ])
  await expect(page.getByText('Revisada por última vez hoy.')).toBeVisible()
})

test('closing a review without saving changes nothing', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/pantry': pantry })
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: 'Revisar despensa' }).click()
  const sheet = page.getByRole('dialog', { name: 'Revisar despensa' })
  await sheet.getByLabel('Cantidad de Arroz').fill('0')
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/pantry/review')).toEqual([])
  expect(api.sent('PUT /api/pantry/*')).toEqual([])
})
