// Mes at a glance: the ring of the month's spending, what the month leaves, a drawing and a
// colour per category, and the movements before the plan on a phone.
import { expect, test } from '@playwright/test'

import { emptySummary, mockApi, TODAY } from './api.ts'

function category(id: number, name: string, monthly_budget_cents: number | null = null) {
  return { id, name, monthly_budget_cents, position: id - 1, archived: false }
}

function movement(
  id: number,
  description: string,
  amount_cents: number,
  kind = 'expense',
  category_id: number | null = null,
) {
  return {
    id,
    day: TODAY,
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

const categories = [category(1, 'Alimentación', 30000), category(2, 'Ocio'), category(3, 'Zzz')]

type Spent = {
  category_id: number | null
  name: string
  spent_cents: number
  budget_cents: number | null
}

function summary(spending: { spent_cents: number; income_cents?: number; by_category: Spent[] }) {
  return { ...emptySummary, spending: { ...emptySummary.spending, ...spending } }
}

// 400 € spent of 1.000 € collected: three quarters on food, the rest shared out.
const november = summary({
  spent_cents: 40000,
  income_cents: 100000,
  by_category: [
    { category_id: 1, name: 'Alimentación', spent_cents: 30000, budget_cents: 30000 },
    { category_id: 2, name: 'Ocio', spent_cents: 6000, budget_cents: null },
    { category_id: 3, name: 'Zzz', spent_cents: 0, budget_cents: null },
    { category_id: null, name: 'Sin categoría', spent_cents: 4000, budget_cents: null },
  ],
})

const movements = [
  movement(4, 'Mercadona', 5430, 'expense', 1),
  movement(3, 'Cosa rara', 900, 'expense', 3),
  movement(2, 'Nómina', 100000, 'income'),
  movement(1, 'Fondo indexado', 20000, 'investment'),
]

test('draws how the spending is shared out and says what the month leaves', async ({ page }) => {
  await mockApi(page, { 'GET /api/finance/summary': november, 'GET /api/categories': categories })
  await page.goto('/dinero')
  await expect(
    page.getByRole('img', {
      name: 'Reparto del gasto: Alimentación 75 %, Ocio 15 %, Sin categoría 10 %',
    }),
  ).toBeVisible()
  await expect(page.getByText(/^Ingresos cobrados\s*1\.000,00\s€$/)).toBeVisible()
  await expect(page.getByText(/^Te queda\s*600,00\s€$/)).toBeVisible()
  await expect(page.getByText('El 60 % de lo ingresado')).toBeVisible()

  // Each category says its part of the spending, next to its name and its amount.
  const byCategory = page.getByRole('heading', { name: 'Por categoría' }).locator('xpath=../..')
  await expect(byCategory.getByText(/^75 %\s*300,00\s€$/)).toBeVisible()
  await expect(byCategory.getByText(/^10 %\s*40,00\s€$/)).toBeVisible()
  // A name draws its emoji by itself; spending without a category gets the neutral mark.
  await expect(byCategory.locator('[data-emoji="🛒"]')).toHaveCount(1)
  await expect(byCategory.locator('[data-emoji="🎉"]')).toHaveCount(1)
  await expect(byCategory.locator('[data-emoji=""]')).toHaveCount(1)
})

test('says in words when more was spent than came in', async ({ page }) => {
  await mockApi(page, {
    'GET /api/finance/summary': summary({
      spent_cents: 125000,
      income_cents: 100000,
      by_category: [{ category_id: 2, name: 'Ocio', spent_cents: 125000, budget_cents: null }],
    }),
    'GET /api/categories': categories,
  })
  await page.goto('/dinero')
  await expect(page.getByText('Has gastado 250,00 € más de lo ingresado')).toBeVisible()
  await expect(page.getByText('Te queda')).toHaveCount(0)
  await expect(page.getByText('de lo ingresado', { exact: false })).toHaveCount(1)
})

test('without income nothing is said about what is left, and without spending no ring is drawn', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/finance/summary': summary({
      spent_cents: 6000,
      by_category: [{ category_id: 2, name: 'Ocio', spent_cents: 6000, budget_cents: null }],
    }),
    'GET /api/categories': categories,
  })
  await page.goto('/dinero')
  await expect(page.getByRole('img', { name: 'Reparto del gasto: Ocio 100 %' })).toBeVisible()
  await expect(page.getByText(/^Ingresos cobrados\s*0,00\s€$/)).toBeVisible()
  await expect(page.getByText('Te queda')).toHaveCount(0)
  await expect(page.getByText(/lo ingresado/)).toHaveCount(0)

  await mockApi(page, { 'GET /api/categories': categories })
  await page.goto('/dinero')
  await expect(page.getByText('Gastado', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /Reparto del gasto/ })).toHaveCount(0)
})

test('each movement shows its category drawing, or what kind of movement it is', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/finance/summary': november,
    'GET /api/categories': categories,
    'GET /api/transactions': movements,
  })
  await page.goto('/dinero')
  await expect(
    page.getByRole('button', { name: /Mercadona/ }).locator('[data-emoji="🛒"]'),
  ).toBeVisible()
  // A category whose name draws nothing still gets a mark, so the rows stay aligned.
  await expect(
    page.getByRole('button', { name: /Cosa rara/ }).locator('[data-emoji=""]'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Nómina/ }).locator('[data-kind="income"]'),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Fondo indexado/ }).locator('[data-kind="investment"]'),
  ).toBeVisible()
  // The drawings are decoration: a row is still named by its words alone.
  await expect(
    page.getByRole('button', { name: /^Mercadona\s*Alimentación\s*54,30\s€$/ }),
  ).toBeVisible()
})

test('on a phone the movements come before the plan; on a wide screen, beside the summary', async ({
  page,
}) => {
  await mockApi(page, {
    'GET /api/finance/summary': november,
    'GET /api/categories': categories,
    'GET /api/transactions': movements,
  })
  const top = async (name: string) =>
    (await page.getByRole('heading', { name, exact: true }).boundingBox())!

  await page.setViewportSize({ width: 375, height: 700 })
  await page.goto('/dinero')
  await expect(page.getByRole('heading', { name: 'Previsto' })).toBeVisible()
  expect((await top('Por categoría')).y).toBeLessThan((await top('Movimientos')).y)
  expect((await top('Movimientos')).y).toBeLessThan((await top('Previsto')).y)
  const width = await page.evaluate<number>('document.documentElement.scrollWidth')
  expect(width).toBeLessThanOrEqual(375)

  await page.setViewportSize({ width: 1280, height: 800 })
  expect((await top('Movimientos')).x).toBeLessThan((await top('Por categoría')).x)
  expect((await top('Por categoría')).y).toBeLessThan((await top('Previsto')).y)
  expect((await top('Previsto')).x).toBe((await top('Por categoría')).x)
})
