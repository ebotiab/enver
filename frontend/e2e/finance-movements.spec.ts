// Movimientos: searching and filtering the month's movements, a category of the summary as a
// filter, and the category a description had the last time, proposed when writing one down.
import { expect, test, type Page, type Route } from '@playwright/test'

import { emptySummary, mockApi, TODAY } from './api.ts'

function category(id: number, name: string) {
  return { id, name, monthly_budget_cents: null, position: id - 1, archived: false }
}

function movement(
  id: number,
  day: string,
  description: string,
  amount_cents: number,
  kind = 'expense',
  category_id: number | null = null,
) {
  return {
    id,
    day,
    description,
    amount_cents,
    kind,
    category_id,
    account: '',
    source: 'manual',
    split_count: null,
    paid_by_me: true,
    settled: false,
    own_cents: amount_cents,
  }
}

const categories = [category(1, 'Alimentación'), category(2, 'Ocio')]

const movements = [
  movement(6, TODAY, 'Supermercado El Árbol', 5430, 'expense', 1),
  movement(5, TODAY, 'Nómina', 190000, 'income'),
  movement(4, '2026-11-28', 'Cine', 900, 'expense', 2),
  movement(3, '2026-11-27', 'Frutería', 1270, 'expense', 1),
  movement(2, '2026-11-26', 'Devolución supermercado', 500, 'refund', 1),
  movement(1, '2026-11-25', 'Cajero', 4000, 'expense'),
]

const summary = {
  ...emptySummary,
  spending: {
    ...emptySummary.spending,
    spent_cents: 11100,
    income_cents: 190000,
    by_category: [
      { category_id: 1, name: 'Alimentación', spent_cents: 6200, budget_cents: 30000 },
      { category_id: 2, name: 'Ocio', spent_cents: 900, budget_cents: null },
      { category_id: null, name: 'Sin categoría', spent_cents: 4000, budget_cents: null },
    ],
  },
}

/** The rows of the list of movements: not the categories of the summary, which say a percent. */
function movementRows(page: Page) {
  return page.getByRole('button', { name: /€$/ }).filter({ hasNotText: '%' })
}

const answers = {
  'GET /api/finance/summary': summary,
  'GET /api/categories': categories,
  'GET /api/transactions': movements,
}

test('searches the movements whatever the accents and says what they add up to', async ({
  page,
}) => {
  await mockApi(page, answers)
  await page.goto('/dinero')
  const rows = movementRows(page)
  await expect(rows).toHaveCount(6)
  // Nothing filtered: no count and nothing to clear.
  await expect(page.getByRole('button', { name: 'Quitar filtros' })).toHaveCount(0)

  await page.getByRole('searchbox', { name: 'Buscar movimiento' }).fill('SUPER arbol')
  await expect(rows).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Supermercado El Árbol/ })).toBeVisible()
  await expect(page.getByText('1 movimiento · 54,30 € gastados')).toBeVisible()

  await page.getByRole('searchbox', { name: 'Buscar movimiento' }).fill('super')
  await expect(rows).toHaveCount(2)
  // The refund is taken off what the two add up to.
  await expect(page.getByText('2 movimientos · 49,30 € gastados')).toBeVisible()

  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  await expect(rows).toHaveCount(6)
  await expect(page.getByRole('searchbox', { name: 'Buscar movimiento' })).toHaveValue('')
})

test('filters by kind and by category', async ({ page }) => {
  await mockApi(page, answers)
  await page.goto('/dinero')
  const rows = movementRows(page)
  await page.getByLabel('Filtrar por tipo').selectOption({ label: 'Ingreso' })
  await expect(rows).toHaveCount(1)
  await expect(page.getByText('1 movimiento · 1.900,00 € ingresados')).toBeVisible()

  await page.getByLabel('Filtrar por tipo').selectOption({ label: 'Gasto' })
  await page.getByLabel('Filtrar por categoría').selectOption({ label: 'Alimentación' })
  await expect(rows).toHaveCount(2)
  await expect(page.getByText('2 movimientos · 67,00 € gastados')).toBeVisible()

  await page.getByLabel('Filtrar por categoría').selectOption({ label: 'Sin categoría' })
  await expect(rows).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Cajero/ })).toBeVisible()
})

test('a search that finds nothing says so and offers to clear the filters', async ({ page }) => {
  await mockApi(page, answers)
  await page.goto('/dinero')
  await page.getByRole('searchbox', { name: 'Buscar movimiento' }).fill('zapatos')
  await expect(page.getByText('Ningún movimiento coincide.')).toBeVisible()
  await expect(movementRows(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  await expect(page.getByRole('button', { name: /Cajero/ })).toBeVisible()
})

test('tapping a category of the summary leaves only its movements, and again brings all back', async ({
  page,
}) => {
  await mockApi(page, answers)
  await page.goto('/dinero')
  const rows = movementRows(page)
  const food = page.getByRole('button', { name: /^Alimentación\s*\d+ %/ })
  await expect(food).toHaveAttribute('aria-pressed', 'false')
  await food.click()
  await expect(food).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(3)
  await expect(page.getByLabel('Filtrar por categoría')).toHaveValue('1')
  await expect(page.getByText('3 movimientos · 62,00 € gastados')).toBeVisible()
  // The movements are brought into view: on a phone they are below the summary.
  await expect(page.getByRole('heading', { name: 'Movimientos' })).toBeInViewport()

  await food.click()
  await expect(food).toHaveAttribute('aria-pressed', 'false')
  await expect(rows).toHaveCount(6)

  await page.getByRole('button', { name: /^Sin categoría/ }).click()
  await expect(rows).toHaveCount(1)
  // A filter by a kind that has no category gives way: the category's movements must show.
  await page.getByLabel('Filtrar por categoría').selectOption({ label: 'Todas las categorías' })
  await page.getByLabel('Filtrar por tipo').selectOption({ label: 'Ingreso' })
  await expect(rows).toHaveCount(1)
  await food.click()
  await expect(page.getByLabel('Filtrar por tipo')).toHaveValue('')
  await expect(rows).toHaveCount(3)
  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  await expect(rows).toHaveCount(6)
})

test('writing a description used before proposes its last category, until the person picks one', async ({
  page,
}) => {
  const api = await mockApi(page, { ...answers, 'POST /api/transactions': movements[0] })
  await page.goto('/dinero')
  await page.getByRole('button', { name: /^Anotar/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await sheet.getByLabel('Importe').fill('3,20')
  await expect(sheet.getByLabel('Categoría')).toHaveValue('')
  await sheet.getByLabel('Concepto').fill('fruteria')
  await expect(sheet.getByLabel('Categoría')).toHaveValue('1')
  await expect(sheet.getByText('(propuesta)')).toBeVisible()
  // A description that is new proposes nothing.
  await sheet.getByLabel('Concepto').fill('Frutería nueva')
  await expect(sheet.getByLabel('Categoría')).toHaveValue('')
  await sheet.getByLabel('Concepto').fill('Frutería')
  await sheet.getByRole('button', { name: 'Anotar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/transactions')).toMatchObject([
    { description: 'Frutería', amount_cents: 320, category_id: 1 },
  ])

  // What the person picks stays, whatever the description says afterwards.
  await page.getByRole('button', { name: /^Anotar/ }).click()
  await sheet.getByLabel('Importe').fill('8')
  await sheet.getByLabel('Categoría').selectOption({ label: 'Ocio' })
  await sheet.getByLabel('Concepto').fill('Frutería')
  await expect(sheet.getByLabel('Categoría')).toHaveValue('2')
  await expect(sheet.getByText('(propuesta)')).toHaveCount(0)
})

test('the search and its filters fit a phone 375 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, answers)
  await page.goto('/dinero')
  await page.getByLabel('Filtrar por categoría').selectOption({ label: 'Alimentación' })
  await page.getByRole('searchbox', { name: 'Buscar movimiento' }).fill('e')
  await expect(page.getByRole('button', { name: 'Quitar filtros' })).toBeVisible()
  const width = await page.evaluate<number>('document.documentElement.scrollWidth')
  expect(width).toBeLessThanOrEqual(375)
})

test('a category archived since is not proposed, and a filter outlives a month without movements', async ({
  page,
}) => {
  const archived = [categories[0], { ...categories[1], archived: true }]
  await mockApi(page, {
    ...answers,
    'GET /api/categories': archived,
    // October has no movements.
    'GET /api/transactions': (route: Route) =>
      route.request().url().includes('month=2026-10') ? [] : movements,
  })
  await page.goto('/dinero')
  await page.getByRole('button', { name: /^Anotar/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await sheet.getByLabel('Concepto').fill('Cine')
  await expect(sheet.getByLabel('Categoría')).toHaveValue('')
  await expect(sheet.getByText('(propuesta)')).toHaveCount(0)
  await sheet.getByLabel('Concepto').fill('Frutería')
  await expect(sheet.getByLabel('Categoría')).toHaveValue('1')
  // A refund has a category too: the proposal stays when the kind changes to one.
  await sheet.getByLabel('Tipo').selectOption({ label: 'Devolución' })
  await expect(sheet.getByLabel('Categoría')).toHaveValue('1')
  await sheet.getByRole('button', { name: 'Cerrar' }).click()

  // A filter set in one month is still shown, and can be cleared, in a month with nothing.
  await page.getByLabel('Filtrar por categoría').selectOption({ label: 'Alimentación' })
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await expect(page.getByText('Ningún movimiento coincide.')).toBeVisible()
  await expect(page.getByLabel('Filtrar por categoría')).toHaveValue('1')
  await page.getByRole('button', { name: 'Quitar filtros' }).click()
  await expect(page.getByText(/No hay movimientos anotados/)).toBeVisible()
})
