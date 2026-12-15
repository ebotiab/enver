// The pantry as a list (issue 163, part 6): searched by name and grouped by the sections of the
// supermarket, with what has none last. Adding, editing and reviewing it are in `meals.spec.ts`
// and `pantry.spec.ts`.
import { expect, test, type Page } from '@playwright/test'

import { mockApi } from './api.ts'

const item = (id: number, name: string, section_id: number | null, fields: object = {}) => ({
  id,
  name,
  quantity: null as number | null,
  unit: '',
  note: '',
  updated_at: '2026-11-30T10:00:00Z',
  section_id,
  ...fields,
})

// In the order of the route, which is not the order of their names nor of their ids.
const SECTIONS = [
  { id: 3, name: 'Lácteos y huevos', position: 0 },
  { id: 1, name: 'Fruta y verdura', position: 1 },
  { id: 5, name: 'Despensa', position: 2 },
]
const oil = item(1, 'Aceite de oliva', 5, { note: 'Botella empezada' })
const rice = item(2, 'Arroz integral', 5, { quantity: 500, unit: 'g' })
const eggs = item(3, 'Huevo', 3, { quantity: 6, unit: 'ud' })
const lemon = item(4, 'Limón', 1, { quantity: 2, unit: 'ud' })
const paprika = item(5, 'Pimentón', null)
// As the API lists it: by name.
const PANTRY = [oil, rice, eggs, lemon, paprika]

const answers = { 'GET /api/pantry': PANTRY, 'GET /api/shopping-sections': SECTIONS }

/** The products under a section, as their rows read. */
const rows = (page: Page, section: string) =>
  page.getByRole('region', { name: section }).getByRole('button')

test('groups the pantry by section in the order of the route, with no section last', async ({
  page,
}) => {
  await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  await expect(page.getByRole('region')).toHaveCount(4)
  await expect(page.getByRole('region').getByRole('heading')).toHaveText([
    'Lácteos y huevos',
    'Fruta y verdura',
    'Despensa',
    'Sin sección',
  ])
  await expect(rows(page, 'Lácteos y huevos')).toHaveText(['Huevo6 ud'])
  await expect(rows(page, 'Fruta y verdura')).toHaveText(['Limón2 ud'])
  await expect(rows(page, 'Despensa')).toHaveText([
    'Aceite de olivaBotella empezadahay',
    'Arroz integral500 g',
  ])
  await expect(rows(page, 'Sin sección')).toHaveText(['Pimentónhay'])
})

test('lists a pantry whose products have no section under one heading', async ({ page }) => {
  await mockApi(page, { ...answers, 'GET /api/pantry': [item(1, 'Arroz', null), paprika] })
  await page.goto('/comida?v=despensa')
  await expect(page.getByRole('region').getByRole('heading')).toHaveText(['Sin sección'])
  await expect(rows(page, 'Sin sección')).toHaveText(['Arrozhay', 'Pimentónhay'])
})

test('searches the pantry by name, whatever the case and the accents', async ({ page }) => {
  await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  const search = page.getByRole('searchbox', { name: 'Buscar en la despensa' })
  await search.fill('LIMON')
  // What is found stays under its section; the sections with nothing found go.
  await expect(page.getByRole('region').getByRole('heading')).toHaveText(['Fruta y verdura'])
  await expect(rows(page, 'Fruta y verdura')).toHaveText(['Limón2 ud'])
  await search.fill('a')
  await expect(page.getByRole('region').getByRole('heading')).toHaveText(['Despensa'])
  await expect(rows(page, 'Despensa')).toHaveCount(2)

  // Nothing found: the screen says so and offers the way back.
  await search.fill('garbanzos')
  await expect(page.getByRole('region')).toHaveCount(0)
  await expect(page.getByText('Ningún producto coincide con lo que buscas.')).toBeVisible()
  await page.getByRole('button', { name: 'Quitar búsqueda' }).click()
  await expect(search).toHaveValue('')
  await expect(page.getByRole('region')).toHaveCount(4)
})

test('a product found by the search opens to be edited as always', async ({ page }) => {
  const api = await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  await page.getByRole('searchbox', { name: 'Buscar en la despensa' }).fill('arroz')
  await page.getByRole('button', { name: /Arroz integral/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar producto' })
  await expect(sheet.getByLabel('Sección')).toHaveValue('5')
  await sheet.getByLabel('Cantidad').fill('250')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/pantry/2')).toEqual([
    { name: 'Arroz integral', quantity: 250, unit: 'g', note: '' },
  ])
  // Its section was not touched, so nothing is filed.
  expect(api.sent('PUT /api/shopping-sections/assignments')).toEqual([])
})

test('files a product under a section, or under none, from its form', async ({ page }) => {
  const api = await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: /Pimentón/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar producto' })
  const section = sheet.getByLabel('Sección')
  await expect(section).toHaveValue('')
  await expect(section.getByRole('option')).toHaveText([
    'Lácteos y huevos',
    'Fruta y verdura',
    'Despensa',
    'Sin sección',
  ])
  await section.selectOption('Despensa')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  // Saved as it was and filed by its name, as from the shopping list.
  expect(api.sent('PUT /api/pantry/5')).toEqual([
    { name: 'Pimentón', quantity: null, unit: '', note: '' },
  ])
  expect(api.sent('PUT /api/shopping-sections/assignments')).toEqual([
    { name: 'Pimentón', section_id: 5 },
  ])

  await page.getByRole('button', { name: /Huevo/ }).click()
  await sheet.getByLabel('Sección').selectOption('Sin sección')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/shopping-sections/assignments')).toContainEqual({
    name: 'Huevo',
    section_id: null,
  })
})

test('a renamed product stays in the section its form shows', async ({ page }) => {
  const api = await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: /Huevo/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar producto' })
  await sheet.getByLabel('Producto').fill('Huevos camperos')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  // Sections go by name: the new name is filed where the form said the product was.
  expect(api.sent('PUT /api/shopping-sections/assignments')).toEqual([
    { name: 'Huevos camperos', section_id: 3 },
  ])

  // One that had no section and was not given one is only renamed; so is a change of case.
  await page.getByRole('button', { name: /Pimentón/ }).click()
  await sheet.getByLabel('Producto').fill('Pimentón dulce')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  await page.getByRole('button', { name: /Limón/ }).click()
  await sheet.getByLabel('Producto').fill('LIMÓN')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/pantry/4')).toHaveLength(1)
  expect(api.sent('PUT /api/shopping-sections/assignments')).toHaveLength(1)
})

test('a save the pantry refuses files nothing', async ({ page }) => {
  const api = await mockApi(page, answers)
  await page.route('**/api/pantry/5', (route) =>
    route.fulfill({ status: 409, json: { detail: 'The pantry already has that item and unit.' } }),
  )
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: /Pimentón/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar producto' })
  await sheet.getByLabel('Producto').fill('Arroz integral')
  await sheet.getByLabel('Sección').selectOption('Fruta y verdura')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet.getByRole('alert')).toHaveText(
    'Ya tienes ese producto con esa unidad en la despensa.',
  )
  expect(api.sent('PUT /api/shopping-sections/assignments')).toEqual([])
})

test('a form opened before the sections arrive keeps the section of its product', async ({
  page,
}) => {
  const api = await mockApi(page, answers)
  // Registered after `mockApi`, so it answers first: the sections come when the test lets them.
  let arrive = () => {}
  const held = new Promise<void>((resolve) => (arrive = resolve))
  await page.route('**/api/shopping-sections', async (route) => {
    await held
    await route.fallback()
  })
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: /Huevo/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar producto' })
  await expect(sheet.getByLabel('Producto')).toHaveValue('Huevo')
  await expect(sheet.getByLabel('Sección')).toHaveCount(0)
  arrive()
  await expect(sheet.getByLabel('Sección')).toHaveValue('3')
  await sheet.getByLabel('Cantidad').fill('12')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/pantry/3')).toHaveLength(1)
  expect(api.sent('PUT /api/shopping-sections/assignments')).toEqual([])
})

test('a new product is not asked its section, which its name already decides', async ({ page }) => {
  await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  await page.getByRole('button', { name: 'Añadir a la despensa' }).click()
  const sheet = page.getByRole('dialog', { name: 'Añadir a la despensa' })
  await expect(sheet.getByLabel('Producto')).toBeVisible()
  await expect(sheet.getByLabel('Sección')).toHaveCount(0)
})

test('the pantry fits a narrow screen, with its search and the way to add', async ({ page }) => {
  await mockApi(page, answers)
  await page.goto('/comida?v=despensa')
  await expect(page.getByRole('searchbox', { name: 'Buscar en la despensa' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Añadir a la despensa' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Revisar despensa' })).toBeVisible()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBe(0)
})
