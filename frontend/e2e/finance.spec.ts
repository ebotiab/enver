import { expect, test, type Route } from '@playwright/test'

import { emptySummary, mockApi, profile, TODAY } from './api.ts'

function category(id: number, name: string, monthly_budget_cents: number | null) {
  return { id, name, monthly_budget_cents, position: id - 1, archived: false }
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
    split_count: null as number | null,
    paid_by_me: true,
    settled: false,
    own_cents: amount_cents,
  }
}

function account(id: number, name: string, kind: string, value_cents: number | null, extra = {}) {
  return {
    id,
    name,
    institution: '',
    kind,
    archived: false,
    value_cents,
    value_day: value_cents === null ? null : '2026-11-01',
    approximate: false,
    ...extra,
  }
}

function worth(day: string, value_cents: number, cash_cents: number, investment_cents: number) {
  return { day, value_cents, cash_cents, investment_cents, pension_cents: 0 }
}

const categories = [
  category(1, 'Alimentación', 30000),
  category(2, 'Ocio', 12000),
  category(3, 'Regalos', null),
]

// November: 412 € spent of 420 € planned, with food over its own budget.
const summary = {
  assets_cents: 3240000,
  debts_cents: 472000,
  net_worth_cents: 2768000,
  history: [
    // Cash and the fund; the rest is the flat less the car loan. No pension was ever held.
    worth('2026-09-01', 2610000, 231000, 1851000),
    worth('2026-10-01', 2695000, 236000, 1931000),
    worth('2026-11-01', 2768000, 240000, 2000000),
  ],
  spending: {
    month: '2026-11',
    spent_cents: 41200,
    income_cents: 190000,
    budget_cents: 42000,
    by_category: [
      { category_id: 1, name: 'Alimentación', spent_cents: 36200, budget_cents: 30000 },
      { category_id: 2, name: 'Ocio', spent_cents: 2000, budget_cents: 12000 },
      { category_id: 3, name: 'Regalos', spent_cents: 0, budget_cents: null },
      { category_id: null, name: 'Sin categoría', spent_cents: 3000, budget_cents: null },
    ],
    planned: [],
    planned_cents: 0,
    planned_income: [],
    planned_income_cents: null,
    available_cents: null,
  },
}

function fixedExpense(id: number, name: string, amount_cents: number, extra = {}) {
  return {
    id,
    name,
    amount_cents,
    category_id: null,
    frequency: 'monthly',
    start_month: '2026-01',
    end_month: null,
    ...extra,
  }
}

const fixedExpenses = [
  fixedExpense(7, 'Gimnasio', 3500, { category_id: 2 }),
  fixedExpense(8, 'Seguro del coche', 38000, {
    frequency: 'yearly',
    start_month: '2026-03',
    end_month: '2028-03',
  }),
]

const movements = [
  movement(5, TODAY, 'Mercadona', 5430, 'expense', 1),
  movement(4, TODAY, 'Nómina', 190000, 'income'),
  movement(3, '2026-11-29', 'Fondo indexado', 20000, 'investment'),
  movement(2, '2026-11-27', 'Jersey devuelto', 2500, 'refund'),
]

const accounts = [
  account(1, 'Cuenta corriente', 'cash', 240000, { institution: 'Banco Uno' }),
  account(2, 'Fondo indexado', 'investment', 2000000, {
    institution: 'Bróker',
    value_day: '2026-11-15',
  }),
  account(3, 'Piso', 'property', 1000000, { approximate: true }),
  account(4, 'Préstamo del coche', 'debt', 472000),
  account(5, 'Cuenta antigua', 'cash', 5000, { archived: true }),
  account(6, 'Cartera', 'crypto', null),
]

const EMPTY = {
  spent_cents: null,
  income_cents: null,
  planned_cents: null,
  planned_income_cents: null,
}

/** 2026: planned from February on, movements only in March and in November. */
const year = {
  year: 2026,
  months: Array.from({ length: 12 }, (_, index) => {
    const month = `2026-${String(index + 1).padStart(2, '0')}`
    if (index === 0) return { ...EMPTY, month }
    const planned = { planned_cents: 127369, planned_income_cents: 235000 }
    if (month === '2026-03') {
      return { month, ...planned, spent_cents: 141050, income_cents: 234000 }
    }
    if (month === '2026-11') return { month, ...planned, spent_cents: 41200, income_cents: 0 }
    return { ...EMPTY, month, ...planned }
  }),
  totals: {
    spent_cents: 182250,
    income_cents: 234000,
    planned_cents: 1401059,
    planned_income_cents: 2585000,
  },
}

function goal(id: number, name: string, extra = {}) {
  return {
    id,
    name,
    target_cents: 500000,
    target_day: '2027-05-31',
    account_id: null,
    saved_cents: 80000,
    current_cents: 80000,
    remaining_cents: 420000,
    months_left: 7,
    monthly_cents: 60000,
    ...extra,
  }
}

const goals = [
  goal(1, 'Viaje a Japón'),
  goal(2, 'Fondo de emergencia', {
    target_cents: 600000,
    target_day: '2026-12-31',
    account_id: 1,
    saved_cents: 0,
    current_cents: 750000,
    remaining_cents: 0,
    months_left: 2,
    monthly_cents: null,
  }),
  goal(3, 'Ordenador', {
    target_cents: 150000,
    target_day: '2026-10-31',
    saved_cents: 50000,
    current_cents: 50000,
    remaining_cents: 100000,
    months_left: null,
    monthly_cents: null,
  }),
]

const everything = {
  'GET /api/finance/summary': summary,
  'GET /api/transactions': movements,
  'GET /api/categories': categories,
  'GET /api/accounts': accounts,
  'GET /api/fixed-expenses': fixedExpenses,
  'GET /api/finance/year': year,
  'GET /api/savings-goals': goals,
  'GET /api/planned-incomes': [
    {
      id: 3,
      name: 'Paga extra de Navidad',
      amount_cents: 120000,
      frequency: 'yearly',
      start_month: '2026-12',
      end_month: null,
    },
  ],
}

test('shows what the month spent against its budget and says which category is over', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/finance/summary': summary, 'GET /api/categories': categories })
  await page.goto('/dinero')
  await expect(page.getByRole('heading', { name: 'Noviembre de 2026' })).toBeVisible()
  await expect(page.getByText('412,00 €')).toBeVisible()
  await expect(
    page.getByRole('meter', { name: 'Gastado del presupuesto del mes' }),
  ).toHaveAttribute('aria-valuenow', '41200')
  await expect(page.getByText('Quedan 8,00 € de 420 € previstos')).toBeVisible()
  await expect(page.getByText('1.900,00 €')).toBeVisible()

  await expect(page.getByRole('heading', { name: 'Por categoría' })).toBeVisible()
  await expect(page.getByRole('meter', { name: 'Gastado en Alimentación' })).toBeVisible()
  await expect(page.getByText('62,00 € de más sobre 300 € previstos')).toBeVisible()
  await expect(page.getByText('Quedan 100,00 € de 120 € previstos')).toBeVisible()
  // Spending without a category has a row; a category with no spending and no budget does not.
  await expect(page.getByText('Sin categoría')).toBeVisible()
  await expect(page.getByText('Regalos')).toHaveCount(0)
  await expect(page.getByText('No hay movimientos anotados en noviembre de 2026.')).toBeVisible()
})

test('lists the movements by day and opens one to change it', async ({ page }) => {
  const api = await mockApi(page, everything)
  await page.goto('/dinero')
  await expect(page.getByRole('heading', { name: 'Hoy', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ayer', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: /vie 27 nov/i })).toBeVisible()
  await expect(page.getByRole('button', { name: /Mercadona.*Alimentación.*54,30/ })).toBeVisible()
  // What comes in carries a plus; an investment is named as such and has none.
  await expect(page.getByRole('button', { name: /Nómina.*Ingreso.*\+1\.900,00/ })).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Jersey devuelto.*Devolución.*\+25,00/ }),
  ).toBeVisible()
  const investment = page.getByRole('button', { name: /Fondo indexado.*Inversión.*200,00/ })
  await expect(investment).toBeVisible()
  await expect(investment).not.toContainText('+')

  await page.getByRole('button', { name: /Mercadona/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar movimiento' })
  await expect(sheet.getByLabel('Importe')).toHaveValue('54,30')
  await sheet.getByLabel('Importe').fill('60')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/transactions/5')).toEqual([
    {
      day: TODAY,
      description: 'Mercadona',
      amount_cents: 6000,
      kind: 'expense',
      category_id: 1,
      account: '',
      source: 'manual',
      split_count: null,
      paid_by_me: true,
      settled: false,
    },
  ])
})

test('records a movement', async ({ page }) => {
  const api = await mockApi(page, { 'GET /api/categories': categories })
  await page.goto('/dinero')
  await page.getByRole('button', { name: 'Anotar movimiento' }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await sheet.getByLabel('Importe').fill('12,50')
  await sheet.getByLabel('Concepto').fill('Café con Marta')
  await sheet.getByLabel('Categoría').selectOption('Ocio')
  await sheet.getByRole('button', { name: 'Anotar', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/transactions')).toEqual([
    {
      day: TODAY,
      description: 'Café con Marta',
      amount_cents: 1250,
      kind: 'expense',
      category_id: 2,
      account: '',
      source: 'manual',
      split_count: null,
      paid_by_me: true,
      settled: false,
    },
  ])
})

test('asks for another month, keeps it in the URL and comes back', async ({ page }) => {
  const asked: string[] = []
  const answer = (json: unknown) => (route: Route) => {
    const url = new URL(route.request().url())
    asked.push(`${url.pathname}${url.search}`)
    return json
  }
  await mockApi(page, {
    'GET /api/finance/summary': answer(emptySummary),
    'GET /api/transactions': answer([]),
  })
  await page.goto('/dinero')
  await page.getByRole('button', { name: 'Mes anterior' }).click()
  await expect(page.getByRole('heading', { name: 'Octubre de 2026' })).toBeVisible()
  await expect(page).toHaveURL(/\/dinero\?mes=2026-10$/)
  await expect(page.getByText('No hay movimientos anotados en octubre de 2026.')).toBeVisible()
  expect(asked).toContain('/api/finance/summary?month=2026-10')
  expect(asked).toContain('/api/transactions?month=2026-10')

  await page.getByRole('button', { name: 'Este mes' }).click()
  await expect(page.getByRole('heading', { name: 'Noviembre de 2026' })).toBeVisible()
  await expect(page).toHaveURL(/\/dinero$/)
  await expect(page.getByRole('button', { name: 'Este mes' })).toHaveCount(0)

  // A link to a month opens on that month.
  await page.goto('/dinero?mes=2026-02')
  await expect(page.getByRole('heading', { name: 'Febrero de 2026' })).toBeVisible()
  // The heading comes from the URL at once; the request may follow a moment later.
  await expect.poll(() => asked).toContain('/api/finance/summary?month=2026-02')
})

test('shows the net worth and the accounts grouped by kind', async ({ page }) => {
  await mockApi(page, everything)
  await page.goto('/dinero?v=patrimonio')
  await expect(page.getByRole('paragraph').filter({ hasText: '27.680 €' })).toBeVisible()
  await expect(page.getByText('Tienes 32.400 € y debes 4.720 €')).toBeVisible()
  await expect(page.getByRole('img', { name: /Evolución del patrimonio/ })).toBeVisible()
  await expect(page.getByText(/Los valores se actualizan a mano/)).toBeVisible()
  // What you have first, what you owe after it, the archived accounts, and then the goals.
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Cuentas y efectivo',
    'Inversiones',
    'Cripto',
    'Inmuebles',
    'Deudas',
    'Archivadas',
    'Objetivos de ahorro',
  ])

  const group = (name: string) =>
    page.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) })
  await expect(group('Cuentas y efectivo')).toContainText('2.400 €')
  await expect(
    group('Inversiones').getByRole('button', {
      name: /Fondo indexado.*Bróker.*20\.000\s€.*15 nov/,
    }),
  ).toBeVisible()
  await expect(group('Inmuebles').getByRole('button', { name: /Piso/ })).toContainText(
    'aprox. 10.000 €',
  )
  await expect(group('Cripto').getByRole('button', { name: /Cartera/ })).toContainText(
    'Sin valorar',
  )
  await expect(group('Deudas')).toContainText('4.720 €')
  await expect(group('Archivadas').getByRole('button', { name: /Cuenta antigua/ })).toBeVisible()
})

test('the net worth chart tells cash from investments and leaves out what was never held', async ({
  page,
}) => {
  await mockApi(page, everything)
  await page.goto('/dinero?v=patrimonio')
  await expect(
    page.getByRole('img', {
      name: /Evolución del patrimonio: de 26\.100\s€ a 27\.680\s€\. Ahora, efectivo 2\.400\s€, inversiones 20\.000\s€$/,
    }),
  ).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'De qué está hecho' }).getByRole('listitem'),
  ).toHaveText(['Patrimonio neto', /Efectivo\s*2\.400\s€/, /Inversiones\s*20\.000\s€/])
})

test('the net worth chart shows the pensions once there is one', async ({ page }) => {
  await mockApi(page, {
    ...everything,
    'GET /api/finance/summary': {
      ...summary,
      history: [
        worth('2026-10-01', 2695000, 236000, 1931000),
        { ...worth('2026-11-01', 3218000, 240000, 2000000), pension_cents: 450000 },
      ],
    },
  })
  await page.goto('/dinero?v=patrimonio')
  await expect(
    page.getByRole('img', { name: /inversiones 20\.000\s€, pensiones 4\.500\s€$/ }),
  ).toBeVisible()
  await expect(
    page.getByRole('list', { name: 'De qué está hecho' }).getByRole('listitem'),
  ).toHaveText([
    'Patrimonio neto',
    /Efectivo\s*2\.400\s€/,
    /Inversiones\s*20\.000\s€/,
    /Pensiones\s*4\.500\s€/,
  ])
})

test('updates the value of several accounts in one sheet', async ({ page }) => {
  const api = await mockApi(page, everything)
  await page.goto('/dinero?v=patrimonio')
  await page.getByRole('button', { name: 'Actualizar valores' }).click()
  const sheet = page.getByRole('dialog', { name: 'Actualizar valores' })
  // Every account in use, by kind; the archived one is not asked for.
  await expect(sheet.getByRole('group')).toHaveText([
    /Cuentas y efectivo/,
    /Inversiones/,
    /Cripto/,
    /Inmuebles/,
    /Deudas/,
  ])
  await expect(sheet.getByLabel(/Cuenta antigua/)).toHaveCount(0)
  const save = sheet.getByRole('button', { name: /Guardar/ })
  await expect(save).toBeDisabled()

  await sheet.getByLabel(/Cuenta corriente/).fill('2.512,30')
  await sheet.getByLabel(/Fondo indexado/).fill('veinte mil')
  await save.click()
  await expect(sheet.getByRole('alert')).toHaveText(/Hay un importe que no se entiende/)
  expect(api.sent('PUT /api/account-values/*')).toHaveLength(0)

  await sheet.getByLabel(/Fondo indexado/).fill('20.450')
  // A debt paid off: zero is a value too.
  await sheet.getByLabel(/Préstamo del coche/).fill('0')
  await sheet.getByRole('button', { name: 'Guardar 3 valores' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent(`PUT /api/account-values/${TODAY}`)).toEqual([
    {
      values: [
        { account_id: 1, value_cents: 251230, approximate: false },
        { account_id: 2, value_cents: 2045000, approximate: false },
        { account_id: 4, value_cents: 0, approximate: false },
      ],
    },
  ])
})

test('an investment says what was put into it against what it is worth', async ({ page }) => {
  await mockApi(page, {
    ...everything,
    'GET /api/accounts': [
      account(1, 'Cuenta corriente', 'cash', 240000, { contributed_cents: 50000 }),
      account(2, 'Fondo indexado', 'investment', 2000000, { contributed_cents: 1600000 }),
      account(7, 'Plan de pensiones', 'pension', 450000, { contributed_cents: 500000 }),
      account(6, 'Cartera', 'crypto', 30000, { contributed_cents: null }),
    ],
    'GET /api/accounts/*/values': [],
  })
  await page.goto('/dinero?v=patrimonio')
  const fund = page.getByRole('button', { name: /^Fondo indexado/ })
  await expect(fund).toContainText(/Aportado 16\.000\s€ · \+4\.000\s€ \(\+25 %\)/)
  await expect(page.getByRole('button', { name: /^Plan de pensiones/ })).toContainText(
    /Aportado 5\.000\s€ · −500\s€ \(−10 %\)/,
  )
  // Only what is invested says it: a bank account does not, whatever is linked to it.
  await expect(page.getByRole('button', { name: /^Cuenta corriente/ })).not.toContainText(
    'Aportado',
  )
  await expect(page.getByRole('button', { name: /^Cartera/ })).not.toContainText('Aportado')

  await fund.click()
  const sheet = page.getByRole('dialog', { name: 'Fondo indexado' })
  await expect(sheet.getByRole('term')).toHaveText(['Aportado', 'Valor', 'Ganancia'])
  await expect(sheet.getByRole('definition')).toHaveText([
    /^16\.000\s€$/,
    /^20\.000\s€$/,
    /^\+4\.000\s€ \(\+25 %\)$/,
  ])
  await sheet.getByRole('button', { name: 'Cerrar' }).click()
  await page.getByRole('button', { name: /^Cartera/ }).click()
  await expect(page.getByRole('dialog', { name: 'Cartera' })).toContainText(
    'elige esta cuenta al anotar una inversión o una retirada',
  )
})

test('an investment is linked to the account it went into, and an imported one keeps its own', async ({
  page,
}) => {
  const imported = {
    ...movement(9, '2026-11-04', 'Aportación al fondo', 30000, 'investment'),
    source: 'csv',
    account_id: 1,
  }
  const api = await mockApi(page, {
    ...everything,
    'GET /api/transactions': [imported],
  })
  await page.goto('/dinero?mes=2026-11')
  await page.getByRole('button', { name: 'Anotar movimiento' }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await sheet.getByLabel('Importe').fill('300')
  await sheet.getByLabel('Concepto').fill('Aportación mensual')
  // Only an investment or a withdrawal asks for an account.
  await expect(sheet.getByLabel('A qué cuenta')).toHaveCount(0)
  await sheet.getByLabel('Tipo').selectOption('Inversión')
  // The accounts money is invested in, in use: not the bank's, the flat or the loan.
  await expect(sheet.getByLabel('A qué cuenta').getByRole('option')).toHaveText([
    'Sin cuenta',
    'Fondo indexado',
    'Cartera',
  ])
  await sheet.getByLabel('A qué cuenta').selectOption('Fondo indexado')
  await sheet.getByRole('button', { name: 'Anotar', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/transactions')).toMatchObject([
    { kind: 'investment', amount_cents: 30000, account_id: 2 },
  ])

  // Saved untouched, the imported one does not say an account: the server keeps its bank's.
  await page.getByRole('button', { name: /Aportación al fondo/ }).click()
  const edit = page.getByRole('dialog', { name: 'Editar movimiento' })
  await expect(edit.getByLabel('A qué cuenta')).toHaveValue('')
  await edit.getByLabel('Concepto').fill('Aportación de noviembre')
  await edit.getByRole('button', { name: 'Guardar' }).click()
  await expect(edit).toBeHidden()
  const [saved] = api.sent('PUT /api/transactions/9') as Record<string, unknown>[]
  expect(saved).toMatchObject({ description: 'Aportación de noviembre' })
  expect(saved).not.toHaveProperty('account_id')

  // Choosing a fund and going back to none still leaves the bank's.
  await page.getByRole('button', { name: /Aportación al fondo/ }).click()
  await edit.getByLabel('A qué cuenta').selectOption('Fondo indexado')
  await edit.getByLabel('A qué cuenta').selectOption('Sin cuenta')
  await edit.getByRole('button', { name: 'Guardar' }).click()
  await expect(edit).toBeHidden()
  expect(api.sent('PUT /api/transactions/9').at(-1)).not.toHaveProperty('account_id')
})

test('a movement leaves its fund when it stops being an investment, or when none is chosen', async ({
  page,
}) => {
  const linked = {
    ...movement(9, '2026-11-04', 'Aportación al fondo', 30000, 'investment'),
    account_id: 2,
  }
  const api = await mockApi(page, { ...everything, 'GET /api/transactions': [linked] })
  await page.goto('/dinero?mes=2026-11')
  await page.getByRole('button', { name: /Aportación al fondo/ }).click()
  const edit = page.getByRole('dialog', { name: 'Editar movimiento' })
  await expect(edit.getByLabel('A qué cuenta')).toHaveValue('2')
  await edit.getByLabel('Tipo').selectOption('Gasto')
  await edit.getByRole('button', { name: 'Guardar' }).click()
  await expect(edit).toBeHidden()
  expect(api.sent('PUT /api/transactions/9').at(-1)).toMatchObject({
    kind: 'expense',
    account_id: null,
  })

  await page.getByRole('button', { name: /Aportación al fondo/ }).click()
  await edit.getByLabel('A qué cuenta').selectOption('Sin cuenta')
  await edit.getByRole('button', { name: 'Guardar' }).click()
  await expect(edit).toBeHidden()
  expect(api.sent('PUT /api/transactions/9').at(-1)).toMatchObject({
    kind: 'investment',
    account_id: null,
  })
})

test('records what an account is worth today and removes an old value', async ({ page }) => {
  const api = await mockApi(page, {
    ...everything,
    'GET /api/accounts/1/values': [
      { day: '2026-10-01', value_cents: 231000, approximate: false },
      { day: '2026-11-01', value_cents: 240000, approximate: true },
    ],
  })
  await page.goto('/dinero?v=patrimonio')
  await page.getByRole('button', { name: /^Cuenta corriente/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Cuenta corriente' })
  // The past values, newest first.
  await expect(sheet.getByRole('listitem')).toHaveText([
    /1 nov.*aprox\. 2\.400,00\s€/,
    /1 oct.*2\.310,00\s€/,
  ])
  await sheet.getByRole('button', { name: 'Eliminar el valor del 1 oct' }).click()
  expect(api.sent('DELETE /api/accounts/1/values/*')).toHaveLength(0)
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect.poll(() => api.sent('DELETE /api/accounts/1/values/2026-10-01')).toHaveLength(1)

  await sheet.getByLabel('Valor', { exact: true }).fill('2.512,30')
  await sheet.getByLabel('Es aproximado').check()
  await sheet.getByRole('button', { name: 'Guardar valor' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent(`PUT /api/accounts/1/values/${TODAY}`)).toEqual([
    { value_cents: 251230, approximate: true },
  ])
})

test('archives an account from its sheet', async ({ page }) => {
  const api = await mockApi(page, everything)
  await page.goto('/dinero?v=patrimonio')
  await page.getByRole('button', { name: /Préstamo del coche/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Préstamo del coche' })
  await expect(sheet.getByLabel('Lo que debes')).toBeVisible()
  await sheet.getByLabel('Archivada').check()
  await sheet.getByRole('button', { name: 'Guardar cuenta' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/accounts/4')).toEqual([
    { name: 'Préstamo del coche', institution: '', kind: 'debt', archived: true },
  ])
})

test('adds an account with what it is worth today', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/dinero?v=patrimonio')
  await expect(page.getByText(/Todavía no tienes cuentas/)).toBeVisible()
  await page.getByRole('button', { name: 'Añadir cuenta' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva cuenta' })
  await sheet.getByLabel('Nombre').fill('Hucha')
  await sheet.getByLabel('Entidad').fill('Casa')
  await sheet.getByLabel('Valor de hoy').fill('150')
  await sheet.getByRole('button', { name: 'Añadir cuenta' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/accounts')).toEqual([
    { name: 'Hucha', institution: 'Casa', kind: 'cash', archived: false },
  ])
  // The mocked API gives every new row the id 999.
  expect(api.sent(`PUT /api/accounts/999/values/${TODAY}`)).toEqual([
    { value_cents: 15000, approximate: false },
  ])
})

test('changes the budget of a category', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/categories': [...categories, { ...category(4, 'Tabaco', 5000), archived: true }],
  })
  await page.goto('/dinero?v=presupuesto')
  // The total leaves the archived category out.
  await expect(page.getByText('Total al mes')).toBeVisible()
  await expect(page.getByText('420 €', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Regalos.*Sin presupuesto/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Archivadas' })).toBeVisible()

  await page.getByRole('button', { name: /Ocio/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar categoría' })
  await expect(sheet.getByLabel('Presupuesto al mes')).toHaveValue('120,00')
  await sheet.getByLabel('Presupuesto al mes').fill('150')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/categories/2')).toEqual([
    { name: 'Ocio', monthly_budget_cents: 15000, position: 1, archived: false, kind: 'expense' },
  ])
})

test('adds a category after the others and says when its name is taken', async ({ page }) => {
  await mockApi(page, { 'GET /api/categories': categories })
  // The API refuses a repeated name with a 409.
  const sent: unknown[] = []
  await page.route('**/api/categories', (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    sent.push(route.request().postDataJSON())
    return route.fulfill({
      status: 409,
      json: { detail: 'There is already a category with that name.' },
    })
  })
  await page.goto('/dinero?v=presupuesto')
  await page.getByRole('button', { name: 'Nueva categoría' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva categoría' })
  await sheet.getByLabel('Nombre').fill('ocio')
  await sheet.getByRole('button', { name: 'Añadir categoría' }).click()
  await expect(sheet.getByRole('alert')).toHaveText('Ya hay una categoría con ese nombre.')
  await expect(sheet).toBeVisible()
  expect(sent).toEqual([
    { name: 'ocio', monthly_budget_cents: null, position: 3, archived: false, kind: 'expense' },
  ])
})

// Fixed expenses and subscriptions -------------------------------------------------------------

test('shows the fixed expenses planned for the month apart from what was spent', async ({
  page,
}) => {
  const planned = [
    {
      fixed_expense_id: 7,
      name: 'Gimnasio',
      amount_cents: 3500,
      category_id: 2,
      frequency: 'monthly',
    },
    {
      fixed_expense_id: 9,
      name: 'Dominio web',
      amount_cents: 1500,
      category_id: null,
      frequency: 'yearly',
    },
  ]
  await mockApi(page, {
    'GET /api/finance/summary': {
      ...summary,
      spending: { ...emptySummary.spending, planned, planned_cents: 5000 },
    },
    'GET /api/categories': categories,
  })
  await page.goto('/dinero')
  // Planned is not spent: the month has spent nothing.
  const spent = page.getByText('Gastado', { exact: true }).locator('xpath=following-sibling::p[1]')
  await expect(spent).toHaveText(/^0,00\s€$/)
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Previsto' }) })
  await expect(
    section.getByText(/No cuentan como cobrado ni gastado hasta que anotas/),
  ).toBeVisible()
  await expect(section.getByText(/^Gimnasio\s*Ocio\s*35,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Dominio web\s*Sin categoría · anual\s*15,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Gastos fijos\s*50,00\s€$/)).toBeVisible()
})

test('without planned income the month budget is unknown, not zero', async ({ page }) => {
  await mockApi(page, { 'GET /api/finance/summary': summary, 'GET /api/categories': categories })
  await page.goto('/dinero')
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Previsto' }) })
  await expect(section.getByText(/^Ingresos previstos\s*Desconocido$/)).toBeVisible()
  await expect(section.getByText(/^Queda tras los gastos fijos\s*Desconocido$/)).toBeVisible()
  await expect(section.getByText(/lo que queda es desconocido, no cero/)).toBeVisible()
  // Income collected (1.900 €) is shown on its own and is not taken for a plan.
  await expect(page.getByText(/^Ingresos cobrados\s*1\.900,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Gastos fijos\s*0,00\s€$/)).toBeVisible()
  await section.getByRole('link', { name: 'Añádelos en Presupuesto' }).click()
  await expect(page.getByRole('heading', { name: 'Ingresos previstos' })).toBeVisible()
})

test('shows planned income apart from income collected and what it leaves', async ({ page }) => {
  await mockApi(page, {
    'GET /api/finance/summary': {
      ...summary,
      spending: {
        ...summary.spending,
        planned: [
          {
            fixed_expense_id: 7,
            name: 'Alquiler',
            amount_cents: 85000,
            category_id: null,
            frequency: 'monthly',
          },
        ],
        planned_cents: 85000,
        planned_income: [
          { planned_income_id: 3, name: 'Nómina', amount_cents: 235000, frequency: 'monthly' },
          { planned_income_id: 4, name: 'Paga extra', amount_cents: 120000, frequency: 'yearly' },
        ],
        planned_income_cents: 355000,
        available_cents: 270000,
      },
    },
    'GET /api/categories': categories,
  })
  await page.goto('/dinero')
  await expect(page.getByText(/^Ingresos cobrados\s*1\.900,00\s€$/)).toBeVisible()
  const section = page.locator('section', { has: page.getByRole('heading', { name: 'Previsto' }) })
  await expect(section.getByText(/^Ingresos previstos\s*3\.550,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Gastos fijos\s*850,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Queda tras los gastos fijos\s*2\.700,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Nómina\s*Ingreso\s*\+2\.350,00\s€$/)).toBeVisible()
  await expect(section.getByText(/^Paga extra\s*Ingreso · anual\s*\+1\.200,00\s€$/)).toBeVisible()
  await expect(section.getByText(/lo que queda es desconocido/)).toHaveCount(0)
})

test('adds planned income in the budget and changes it to a one-off', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/categories': categories,
    'GET /api/planned-incomes': [],
  })
  await page.goto('/dinero?v=presupuesto')
  await expect(page.getByText('Todavía no tienes ingresos previstos.')).toBeVisible()
  await page.getByRole('button', { name: 'Nuevo ingreso previsto' }).click()
  let sheet = page.getByRole('dialog', { name: 'Nuevo ingreso previsto' })
  await sheet.getByLabel('Nombre').fill('Nómina')
  await sheet.getByLabel('Importe').fill('2.350')
  await sheet.getByLabel('Primer mes').fill('2027-01')
  await sheet.getByRole('button', { name: 'Añadir ingreso previsto' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/planned-incomes')).toEqual([
    {
      name: 'Nómina',
      amount_cents: 235000,
      frequency: 'monthly',
      start_month: '2027-01',
      end_month: null,
    },
  ])

  const bonus = {
    id: 4,
    name: 'Bonus',
    amount_cents: 50000,
    frequency: 'monthly',
    start_month: '2027-03',
    end_month: null,
  }
  api.answer('GET /api/planned-incomes', [bonus])
  await page.reload()
  await page.getByRole('button', { name: /Bonus.*Cada mes desde marzo de 2027.*500/ }).click()
  sheet = page.getByRole('dialog', { name: 'Editar ingreso previsto' })
  await sheet.getByLabel('Último mes').fill('2027-03')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/planned-incomes/4')).toEqual([
    {
      name: 'Bonus',
      amount_cents: 50000,
      frequency: 'monthly',
      start_month: '2027-03',
      end_month: '2027-03',
    },
  ])
})

test('deletes planned income', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/categories': categories,
    'GET /api/planned-incomes': [
      {
        id: 4,
        name: 'Nómina',
        amount_cents: 235000,
        frequency: 'monthly',
        start_month: '2026-01',
        end_month: null,
      },
    ],
  })
  await page.goto('/dinero?v=presupuesto')
  await page.getByRole('button', { name: /Nómina/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar ingreso previsto' })
  await sheet.getByRole('button', { name: 'Eliminar' }).click()
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('DELETE /api/planned-incomes/4')).toHaveLength(1)
})

test('lists the fixed expenses in the budget and adds one', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/categories': categories,
    'GET /api/fixed-expenses': [],
  })
  await page.goto('/dinero?v=presupuesto')
  await expect(page.getByText('Todavía no tienes gastos fijos ni suscripciones.')).toBeVisible()
  api.answer('GET /api/fixed-expenses', fixedExpenses)

  await page.getByRole('button', { name: 'Nuevo gasto fijo' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nuevo gasto fijo' })
  // It starts this month, with no end.
  await expect(sheet.getByLabel('Primer mes')).toHaveValue('2026-11')
  await expect(sheet.getByLabel('Último mes')).toHaveValue('')
  await sheet.getByLabel('Nombre').fill('Gimnasio')
  await sheet.getByLabel('Importe').fill('35')
  await sheet.getByLabel('Categoría').selectOption('Ocio')
  await sheet.getByRole('button', { name: 'Añadir gasto fijo' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/fixed-expenses')).toEqual([
    {
      name: 'Gimnasio',
      amount_cents: 3500,
      category_id: 2,
      frequency: 'monthly',
      start_month: '2026-11',
      end_month: null,
    },
  ])

  // The list says how often each one falls and from when.
  await expect(
    page.getByRole('button', { name: /Gimnasio.*Cada mes desde enero de 2026 · Ocio.*35/ }),
  ).toBeVisible()
  await expect(
    page.getByRole('button', { name: /Seguro del coche.*Cada año en marzo, de 2026 a 2028.*380/ }),
  ).toBeVisible()
})

test('changes a fixed expense to yearly with a last month that is not before the first', async ({
  page,
}) => {
  const api = await mockApi(page, {
    'GET /api/categories': categories,
    'GET /api/fixed-expenses': fixedExpenses,
  })
  await page.goto('/dinero?v=presupuesto')
  await page.getByRole('button', { name: /Gimnasio/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar gasto fijo' })
  await expect(sheet.getByLabel('Importe')).toHaveValue('35,00')
  await sheet.getByLabel('Se paga').selectOption('Cada año')
  await sheet.getByLabel('Primer mes').fill('2026-09')
  await sheet.getByLabel('Último mes').fill('2026-08')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet.getByRole('alert')).toHaveText(
    'El último mes no puede ser anterior al primero.',
  )
  expect(api.sent('PUT /api/fixed-expenses/7')).toEqual([])

  await sheet.getByLabel('Último mes').fill('2028-09')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/fixed-expenses/7')).toEqual([
    {
      name: 'Gimnasio',
      amount_cents: 3500,
      category_id: 2,
      frequency: 'yearly',
      start_month: '2026-09',
      end_month: '2028-09',
    },
  ])
})

test('deletes a fixed expense', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/categories': categories,
    'GET /api/fixed-expenses': fixedExpenses,
  })
  await page.goto('/dinero?v=presupuesto')
  await page.getByRole('button', { name: /Seguro del coche/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar gasto fijo' })
  await sheet.getByRole('button', { name: 'Eliminar' }).click()
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('DELETE /api/fixed-expenses/8')).toHaveLength(1)
})

// Savings goals ----------------------------------------------------------------------------------

test('shows how much is left of each goal and what to put aside each month', async ({ page }) => {
  await mockApi(page, everything)
  await page.goto('/dinero?v=patrimonio')
  const section = page.locator('section', {
    has: page.getByRole('heading', { name: 'Objetivos de ahorro' }),
  })
  const trip = section.getByRole('button', { name: /Viaje a Japón/ })
  await expect(trip).toContainText('Para el 31 may 2027')
  await expect(trip).toContainText(/Faltan 4\.200\s€ de 5\.000\s€/)
  await expect(trip).toContainText(/Aparta 600\s€ al mes hasta mayo de 2027/)
  await expect(section.getByRole('meter', { name: 'Ahorrado para Viaje a Japón' })).toHaveAttribute(
    'aria-valuenow',
    '80000',
  )
  // Saved in an account, and past its target: reached, the bar full but not over.
  const fund = section.getByRole('button', { name: /Fondo de emergencia/ })
  await expect(fund).toContainText(/Conseguido: 6\.000\s€ · en Cuenta corriente/)
  await expect(fund).not.toContainText('Aparta')
  await expect(
    section.getByRole('meter', { name: 'Ahorrado para Fondo de emergencia' }),
  ).toHaveAttribute('aria-valuenow', '600000')
  // Its day has passed: what is left is still said.
  const computer = section.getByRole('button', { name: /Ordenador/ })
  await expect(computer).toContainText(/Faltan 1\.000\s€ de 1\.500\s€/)
  await expect(computer).toContainText('La fecha ya pasó')
})

test('adds a goal by hand, then keeps it in an account', async ({ page }) => {
  const api = await mockApi(page, {
    'GET /api/accounts': accounts,
    'GET /api/savings-goals': [],
  })
  await page.goto('/dinero?v=patrimonio')
  await expect(page.getByText(/Todavía no tienes objetivos/)).toBeVisible()
  await page.getByRole('button', { name: 'Nuevo objetivo' }).click()
  let sheet = page.getByRole('dialog', { name: 'Nuevo objetivo' })
  await sheet.getByLabel('Nombre').fill('Viaje a Japón')
  await sheet.getByLabel('Importe').fill('5.000')
  await sheet.getByLabel('Para el').fill('2027-05-31')
  await sheet.getByLabel('Ahorrado hasta ahora').fill('800')
  await sheet.getByRole('button', { name: 'Añadir objetivo' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/savings-goals')).toEqual([
    {
      name: 'Viaje a Japón',
      target_cents: 500000,
      target_day: '2027-05-31',
      account_id: null,
      saved_cents: 80000,
    },
  ])

  api.answer('GET /api/savings-goals', [goal(1, 'Viaje a Japón')])
  await page.reload()
  await page.getByRole('button', { name: /Viaje a Japón/ }).click()
  sheet = page.getByRole('dialog', { name: 'Editar objetivo' })
  await expect(sheet.getByLabel('Ahorrado hasta ahora')).toHaveValue('800,00')
  // Only accounts that can hold savings are offered: no debts, nothing archived.
  const options = sheet.getByLabel('Dónde lo ahorras').locator('option')
  await expect(options).toHaveText([
    'En ninguna cuenta: lo anoto a mano',
    'Cuenta corriente',
    'Fondo indexado',
    'Piso',
    'Cartera',
  ])
  await sheet.getByLabel('Dónde lo ahorras').selectOption('Fondo indexado')
  await expect(sheet.getByLabel('Ahorrado hasta ahora')).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/savings-goals/1')).toEqual([
    {
      name: 'Viaje a Japón',
      target_cents: 500000,
      target_day: '2027-05-31',
      account_id: 2,
      saved_cents: 80000,
    },
  ])
})

test('deletes a goal', async ({ page }) => {
  const api = await mockApi(page, everything)
  await page.goto('/dinero?v=patrimonio')
  await page.getByRole('button', { name: /Ordenador/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar objetivo' })
  await sheet.getByRole('button', { name: 'Eliminar' }).click()
  await sheet.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('DELETE /api/savings-goals/3')).toHaveLength(1)
})

// The year ---------------------------------------------------------------------------------------

test('the year draws its months and says where the money went and came from', async ({ page }) => {
  await mockApi(page, {
    'GET /api/categories': categories,
    'GET /api/finance/year': {
      ...year,
      spending: [
        { category_id: 1, name: 'Alimentación', cents: 136688 },
        { category_id: null, name: 'Sin categoría', cents: 45562 },
      ],
      income: [
        { category_id: 9, name: 'Nómina', cents: 222300 },
        { category_id: 10, name: 'Intereses', cents: 11700 },
      ],
    },
  })
  await page.goto('/dinero?v=anual')

  // What came in, what was spent and what was kept, as figures and as a chart with its words.
  const glance = page.getByRole('term')
  await expect(glance).toHaveText(['Ingresado', 'Gastado', 'Ahorrado'])
  await expect(page.getByRole('definition')).toHaveText(['2.340 €', '1.823 €', '518 €'])
  const chart = page.getByRole('img', { name: /Ingresos, gastos y ahorro de cada mes/ })
  await expect(chart).toHaveAccessibleName(/marzo: ingresado 2\.340,00\s€, gastado 1\.410,50\s€/)
  // A month without movements is not in it: it is empty, not zero.
  await expect(chart).not.toHaveAccessibleName(/enero|mayo/)
  await expect(chart.locator('rect')).toHaveCount(3)

  const spending = page.getByRole('list', { name: 'Gasto del año por categoría' })
  await expect(spending.getByRole('listitem')).toHaveText([
    /Alimentación\s*75 %\s*1\.366,88\s€/,
    /Sin categoría\s*25 %\s*455,62\s€/,
  ])
  // The same emoji and ring as in the month.
  await expect(spending.locator('[data-emoji="🛒"]')).toHaveCount(1)
  await expect(
    page.getByRole('img', { name: /Reparto del gasto del año: Alimentación 75 %/ }),
  ).toBeVisible()
  const income = page.getByRole('list', { name: 'Ingresos del año por categoría' })
  await expect(income.getByRole('listitem')).toHaveText([
    /Nómina\s*95 %\s*2\.223,00\s€/,
    /Intereses\s*5 %\s*117,00\s€/,
  ])
})

test('a year without movements shows no chart, only what is planned', async ({ page }) => {
  const none = { spent_cents: null, income_cents: null }
  await mockApi(page, {
    'GET /api/finance/year': {
      ...year,
      months: year.months.map((month) => ({ ...month, ...none })),
      totals: { ...year.totals, ...none },
    },
  })
  await page.goto('/dinero?v=anual')
  await expect(page.getByRole('table', { name: 'Total de 2026' })).toBeVisible()
  await expect(page.getByRole('img')).toHaveCount(0)
  await expect(page.getByText('Ingresado')).toHaveCount(0)
})

function byKind(spending: unknown, income: unknown) {
  return (route: Route) => (route.request().url().includes('kind=income') ? income : spending)
}

const sources = [
  {
    id: 9,
    name: 'Nómina',
    monthly_budget_cents: null,
    position: 0,
    archived: false,
    kind: 'income',
  },
  {
    id: 10,
    name: 'Intereses',
    monthly_budget_cents: null,
    position: 1,
    archived: false,
    kind: 'income',
  },
]

test('an income is filed under an income category, and the list says which', async ({ page }) => {
  const api = await mockApi(page, {
    ...everything,
    'GET /api/categories': byKind(categories, sources),
    'GET /api/transactions': [
      { ...movement(7, '2026-11-02', 'Nómina de noviembre', 190000, 'income'), category_id: 9 },
    ],
    'POST /api/transactions': {},
  })
  await page.goto('/dinero')
  await expect(page.getByRole('button', { name: /Nómina de noviembre/ })).toContainText(
    'Ingreso, Nómina',
  )

  await page.getByRole('button', { name: 'Anotar movimiento' }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await sheet.getByLabel('Importe').fill('12')
  await sheet.getByLabel('Concepto').fill('Intereses de la cuenta')
  await sheet.getByLabel('Tipo').selectOption('Ingreso')
  // Only income categories are offered to an income.
  const category = sheet.getByLabel('Categoría')
  await expect(category.getByRole('option')).toHaveText(['Sin categoría', 'Nómina', 'Intereses'])
  await category.selectOption('Intereses')
  await sheet.getByRole('button', { name: 'Anotar', exact: true }).click()

  await expect(sheet).toBeHidden()
  const [sent] = api.sent('POST /api/transactions') as { kind: string; category_id: number }[]
  expect([sent.kind, sent.category_id]).toEqual(['income', 10])
})

test('income categories are added and listed with the budget', async ({ page }) => {
  const api = await mockApi(page, {
    ...everything,
    'GET /api/categories': byKind(categories, sources),
    'POST /api/categories': {},
  })
  await page.goto('/dinero?v=presupuesto')
  await expect(page.getByRole('heading', { name: 'Categorías de ingreso' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Intereses' })).toBeVisible()

  await page.getByRole('button', { name: 'Añadir categoría de ingreso' }).click()
  const sheet = page.getByRole('dialog', { name: 'Nueva categoría de ingreso' })
  // Nothing is planned to be spent on an income: no budget to fill in.
  await expect(sheet.getByLabel('Presupuesto al mes')).toHaveCount(0)
  await sheet.getByLabel('Nombre').fill('Alquiler cobrado')
  await sheet.getByRole('button', { name: 'Añadir categoría' }).click()

  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/categories')).toEqual([
    {
      name: 'Alquiler cobrado',
      monthly_budget_cents: null,
      position: 2,
      archived: false,
      kind: 'income',
    },
  ])
})

test('shows the twelve months planned against real, with empty months left empty', async ({
  page,
}) => {
  await mockApi(page, { 'GET /api/finance/year': year })
  await page.goto('/dinero?v=anual')
  await expect(page.getByRole('heading', { name: '2026' })).toBeVisible()
  const months = page.getByRole('table').filter({ hasNot: page.getByText(/^Total de/) })
  await expect(months).toHaveCount(12)

  const total = page.getByRole('table', { name: 'Total de 2026' })
  await expect(total.getByRole('row', { name: /Ingresos/ })).toHaveText(
    /Ingresos\s*25\.850,00\s€\s*2\.340,00\s€/,
  )
  await expect(total.getByRole('row', { name: /Gastos/ })).toHaveText(
    /Gastos\s*14\.010,59\s€\s*1\.822,50\s€/,
  )

  const march = page.getByRole('table', { name: 'Marzo' })
  await expect(march.getByRole('row', { name: /Ingresos/ })).toHaveText(
    /Ingresos\s*2\.350,00\s€\s*2\.340,00\s€/,
  )
  await expect(march.getByRole('row', { name: /Gastos/ })).toHaveText(
    /Gastos\s*1\.273,69\s€\s*1\.410,50\s€/,
  )
  // Planned but nothing recorded: the real side is empty, not a zero spent.
  const may = page.getByRole('table', { name: 'Mayo' })
  await expect(may.getByRole('row', { name: /Gastos/ })).toHaveText(/1\.273,69\s€\s*—\s*Sin datos$/)
  await expect(may.getByText('Sin datos')).toHaveCount(2)
  // Nothing at all: every cell is empty.
  const january = page.getByRole('table', { name: 'Enero' })
  await expect(january.getByText('Sin datos')).toHaveCount(4)
  await expect(january).not.toContainText('€')
  // A real zero stays a zero.
  await expect(
    page.getByRole('table', { name: 'Noviembre' }).getByRole('row', { name: /Ingresos/ }),
  ).toHaveText(/2\.350,00\s€\s*0,00\s€$/)

  // Another year, kept in the URL, and back.
  await page.getByRole('button', { name: 'Año anterior' }).click()
  await expect(page.getByRole('heading', { name: '2025' })).toBeVisible()
  await expect(page).toHaveURL(/anio=2025/)
  await page.getByRole('button', { name: 'Este año' }).click()
  await expect(page.getByRole('heading', { name: '2026' })).toBeVisible()
})

test('opens a month of the year in Mes', async ({ page }) => {
  await mockApi(page, everything)
  await page.goto('/dinero?v=anual')
  await page.getByRole('link', { name: 'Marzo' }).click()
  await expect(page.getByRole('heading', { name: 'Marzo de 2026' })).toBeVisible()
  await expect(page).toHaveURL(/mes=2026-03/)
})

test('fits a phone 375 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, everything)
  const views = [
    // The longest month name, with the button back to this month beside it.
    { url: '/dinero?mes=2026-09', shows: page.getByRole('heading', { name: 'Movimientos' }) },
    { url: '/dinero?v=anual', shows: page.getByRole('heading', { name: 'Mes a mes' }) },
    { url: '/dinero?v=patrimonio', shows: page.getByRole('heading', { name: 'Deudas' }) },
    { url: '/dinero?v=presupuesto', shows: page.getByText('Total al mes') },
  ]
  for (const view of views) {
    await page.goto(view.url)
    await expect(view.shows).toBeVisible()
    // Nothing may stick out of the screen: the page must not scroll sideways.
    const width = await page.evaluate<number>('document.documentElement.scrollWidth')
    expect(width).toBeLessThanOrEqual(375)
  }
  // The goal form, with its date picker, stays inside the sheet.
  await page.goto('/dinero?v=patrimonio')
  await page.getByRole('button', { name: /Viaje a Japón/ }).click()
  const goalSheet = page.getByRole('dialog', { name: 'Editar objetivo' })
  const goalBox = await goalSheet.boundingBox()
  const dayBox = await goalSheet.getByLabel('Para el').boundingBox()
  expect(dayBox!.x + dayBox!.width).toBeLessThanOrEqual(goalBox!.x + goalBox!.width)
  await page.goto('/dinero?v=presupuesto')

  // The fixed expense form, with its two month pickers, stays inside the sheet.
  await page.getByRole('button', { name: /Seguro del coche/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar gasto fijo' })
  const sheetBox = await sheet.boundingBox()
  for (const label of ['Primer mes', 'Último mes']) {
    const box = await sheet.getByLabel(label).boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(sheetBox!.x + sheetBox!.width)
  }
})

// Importing from a bank's CSV ----------------------------------------------------------------

function candidate(line: number, description: string, amount_cents: number, extra = {}) {
  return {
    line,
    day: '2026-11-0' + String(line),
    description,
    amount_cents,
    kind: 'expense',
    category_id: null,
    currency: 'EUR',
    other_currency: false,
    duplicate: false,
    selected: true,
    ...extra,
  }
}

const preview = {
  rows: [
    candidate(2, 'Panadería Inventada', 1250, { category_id: 1 }),
    candidate(3, 'Librería Ficticia con un nombre muy largo de verdad', 2000, {
      duplicate: true,
      selected: false,
    }),
    candidate(4, 'Nómina Ejemplo', 150000, { kind: 'income' }),
  ],
  skipped: 1,
}

const CSV = 'Fecha;Concepto;Importe\n02/11/2026;Panadería Inventada;-12,50\n'

async function openImport(page: import('@playwright/test').Page) {
  await page.goto('/dinero')
  await page.getByRole('button', { name: 'Importar movimientos de un CSV' }).click()
  return page.getByRole('dialog', { name: 'Importar movimientos' })
}

test('previews a CSV, lets each row be changed and saves only after confirming', async ({
  page,
}) => {
  const api = await mockApi(page, {
    ...everything,
    'POST /api/transactions/import/preview': preview,
    'POST /api/transactions/import': { imported: 2 },
  })
  const sheet = await openImport(page)
  await sheet.getByLabel('Archivo CSV').setInputFiles({
    name: 'banco.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(CSV),
  })

  const rows = sheet.getByRole('list', { name: 'Movimientos del archivo' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  expect(api.sent('POST /api/transactions/import/preview')).toEqual([{ text: CSV }])
  await expect(sheet.getByText('1 parece ya anotado y queda sin marcar.')).toBeVisible()
  // Each row shows its kind and its proposed category; the duplicate is marked and not chosen.
  const bakery = rows.filter({ hasText: 'Panadería Inventada' })
  await expect(bakery.getByLabel('Tipo')).toHaveValue('expense')
  await expect(bakery.getByLabel('Categoría')).toHaveValue('1')
  const duplicate = rows.filter({ hasText: 'Librería Ficticia' })
  await expect(duplicate.getByText('Posible duplicado')).toBeVisible()
  await expect(duplicate.getByRole('checkbox')).not.toBeChecked()
  // Nothing is saved while reviewing.
  expect(api.sent('POST /api/transactions/import')).toEqual([])

  await bakery.getByLabel('Categoría').selectOption('Ocio')
  await rows.filter({ hasText: 'Nómina Ejemplo' }).getByLabel('Tipo').selectOption('Traspaso')
  await sheet.getByRole('button', { name: 'Importar 2 movimientos' }).click()

  await expect(sheet).toBeHidden()
  await expect(page.getByText('2 movimientos importados.')).toBeVisible()
  expect(api.sent('POST /api/transactions/import')).toEqual([
    {
      rows: [
        {
          day: '2026-11-02',
          description: 'Panadería Inventada',
          amount_cents: 1250,
          kind: 'expense',
          category_id: 2,
          account: '',
        },
        {
          day: '2026-11-04',
          description: 'Nómina Ejemplo',
          amount_cents: 150000,
          kind: 'transfer',
          category_id: null,
          account: '',
        },
      ],
    },
  ])
})

test('imports a file into the account imported last, or the one chosen', async ({ page }) => {
  const imported = accounts.map((each) =>
    each.id === 1 ? { ...each, imported_until: '2026-10-31' } : each,
  )
  const api = await mockApi(page, {
    ...everything,
    'GET /api/accounts': imported,
    'POST /api/transactions/import/preview': preview,
    'POST /api/transactions/import': { imported: 2 },
  })
  const sheet = await openImport(page)
  await sheet.getByLabel('O pega el contenido').fill(CSV)
  await sheet.getByRole('button', { name: 'Revisar' }).click()

  // The account that got the last file is already chosen, and says up to when it has movements.
  const account = sheet.getByLabel('Cuenta del archivo')
  await expect(account).toHaveValue('1')
  await expect(sheet.getByText('Importada hasta el 31 oct.', { exact: false })).toBeVisible()
  // An archived account is not offered.
  await expect(account.getByRole('option', { name: 'Cuenta antigua' })).toHaveCount(0)

  await account.selectOption('Fondo indexado · Bróker')
  await expect(sheet.getByText('Importada hasta', { exact: false })).toBeHidden()
  await sheet.getByRole('button', { name: 'Importar 2 movimientos' }).click()

  await expect(sheet).toBeHidden()
  const [sent] = api.sent('POST /api/transactions/import') as { account_id?: number }[]
  expect(sent.account_id).toBe(2)
})

test('an account says up to which day its movements were imported', async ({ page }) => {
  await mockApi(page, {
    ...everything,
    'GET /api/accounts': accounts.map((each) =>
      each.id === 1 ? { ...each, imported_until: '2026-10-31' } : each,
    ),
  })
  await page.goto('/dinero?v=patrimonio')

  const row = page.getByRole('button', { name: /^Cuenta corriente/ })
  await expect(row).toContainText('Importada hasta el 31 oct')
  await expect(page.getByRole('button', { name: /^Fondo indexado/ })).not.toContainText('Importada')
})

test('says why a pasted CSV cannot be imported and saves nothing', async ({ page }) => {
  const api = await mockApi(page, everything)
  await page.route('**/api/transactions/import/preview', (route) =>
    route.fulfill({
      status: 422,
      json: { detail: { code: 'missing_columns', missing: ['amount'], line: null } },
    }),
  )
  const sheet = await openImport(page)
  await sheet.getByLabel('O pega el contenido').fill('Fecha;Concepto\n02/11/2026;Algo\n')
  await sheet.getByRole('button', { name: 'Revisar' }).click()

  await expect(sheet.getByRole('alert')).toHaveText(
    'Al archivo le faltan columnas: importe. Hacen falta la fecha, el concepto y el importe.',
  )
  expect(api.sent('POST /api/transactions/import')).toEqual([])
})

test('the import preview fits a phone 375 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, { ...everything, 'POST /api/transactions/import/preview': preview })
  const sheet = await openImport(page)
  await sheet.getByLabel('O pega el contenido').fill(CSV)
  await sheet.getByRole('button', { name: 'Revisar' }).click()
  await expect(sheet.getByRole('button', { name: 'Importar 2 movimientos' })).toBeVisible()
  const width = await page.evaluate<number>('document.documentElement.scrollWidth')
  expect(width).toBeLessThanOrEqual(375)
  // Every row of the preview, with its selects, fits inside the screen.
  const list = sheet.getByRole('list', { name: 'Movimientos del archivo' })
  const box = await list.boundingBox()
  expect(box && box.x + box.width).toBeLessThanOrEqual(375)
  for (const select of await list.getByRole('combobox').all()) {
    const edge = await select.boundingBox()
    expect(edge && edge.x + edge.width).toBeLessThanOrEqual(375)
  }
})

// Shared expenses (the module in Ajustes) ---------------------------------------------------------

const sharedOn = { 'GET /api/profile': { ...profile, shared_expenses: true } }

const rent = {
  ...movement(20, '2026-11-02', 'Alquiler del piso', 90000, 'expense', 1),
  split_count: 3,
  own_cents: 30000,
}
const gas = {
  ...movement(21, '2026-11-12', 'Gas', 6000),
  split_count: 2,
  paid_by_me: false,
  own_cents: 3000,
}

const sharedMonth = {
  month: '2026-11',
  total_cents: 96000,
  own_cents: 33000,
  to_collect_cents: 60000,
  to_pay_cents: 3000,
  transactions: [rent, gas],
}

test('with the module off, nothing of shared expenses shows', async ({ page }) => {
  const api = await mockApi(page, {
    ...everything,
    'GET /api/transactions': [rent],
    'GET /api/finance/shared': sharedMonth,
  })
  await page.goto('/dinero')
  await expect(page.getByRole('button', { name: /Alquiler del piso/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Compartido' })).toBeHidden()
  await expect(page.getByText(/Compartido entre/)).toBeHidden()
  expect(api.sent('GET /api/finance/shared')).toEqual([])

  // Editing keeps how it was shared, without showing it.
  await page.getByRole('button', { name: /Alquiler del piso/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar movimiento' })
  await expect(sheet.getByLabel('Gasto compartido')).toBeHidden()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/transactions/20')).toMatchObject([
    { amount_cents: 90000, split_count: 3, paid_by_me: true, settled: false },
  ])

  await page.getByRole('button', { name: 'Anotar movimiento' }).click()
  await expect(page.getByLabel('Gasto compartido')).toBeHidden()
})

test('records an expense shared between three that someone else paid', async ({ page }) => {
  const api = await mockApi(page, { ...sharedOn, 'GET /api/categories': categories })
  await page.goto('/dinero')
  await page.getByRole('button', { name: 'Anotar movimiento' }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await sheet.getByLabel('Importe').fill('900')
  await sheet.getByLabel('Concepto').fill('Alquiler')
  await sheet.getByLabel('Gasto compartido').check()
  await sheet.getByLabel('Personas').fill('3')
  await sheet.getByLabel('Lo pagó').selectOption('Otra persona')
  await sheet.getByRole('button', { name: 'Anotar', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/transactions')).toEqual([
    {
      day: TODAY,
      description: 'Alquiler',
      amount_cents: 90000,
      kind: 'expense',
      category_id: null,
      account: '',
      source: 'manual',
      split_count: 3,
      paid_by_me: false,
      settled: false,
    },
  ])
})

test('only an expense can be shared', async ({ page }) => {
  await mockApi(page, sharedOn)
  await page.goto('/dinero')
  await page.getByRole('button', { name: 'Anotar movimiento' }).click()
  const sheet = page.getByRole('dialog', { name: 'Anotar movimiento' })
  await expect(sheet.getByLabel('Gasto compartido')).toBeVisible()
  await sheet.getByLabel('Tipo').selectOption('Ingreso')
  await expect(sheet.getByLabel('Gasto compartido')).toBeHidden()
})

test('shows what is shared in the month and marks an expense settled', async ({ page }) => {
  const api = await mockApi(page, {
    ...everything,
    ...sharedOn,
    'GET /api/transactions': [rent, gas],
    'GET /api/finance/shared': sharedMonth,
  })
  await page.goto('/dinero')
  await expect(
    page.getByRole('button', { name: /Alquiler del piso.*Compartido entre 3, tu parte 300,00/ }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Compartido' })).toBeVisible()
  for (const [label, amount] of [
    ['Total compartido', '960,00'],
    ['Tu parte', '330,00'],
    ['Te deben', '600,00'],
    ['Debes', '30,00'],
  ]) {
    await expect(page.getByText(label, { exact: true }).locator('..')).toContainText(amount)
  }
  await expect(page.getByText(/Te deben 600,00/)).toBeVisible()
  await expect(page.getByText(/Debes 30,00/)).toBeVisible()

  await page.getByRole('checkbox', { name: 'Saldado: Alquiler del piso' }).check()
  await expect.poll(() => api.sent('PUT /api/transactions/20')).toHaveLength(1)
  const { id: _id, own_cents: _own, ...body } = rent
  expect(api.sent('PUT /api/transactions/20')).toEqual([{ ...body, settled: true }])
})

test('the shared expenses fit a phone 375 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, {
    ...everything,
    ...sharedOn,
    'GET /api/transactions': [rent, gas],
    'GET /api/finance/shared': sharedMonth,
  })
  await page.goto('/dinero')
  await expect(page.getByRole('heading', { name: 'Compartido' })).toBeVisible()
  const width = await page.evaluate<number>('document.documentElement.scrollWidth')
  expect(width).toBeLessThanOrEqual(375)
  await page.getByRole('button', { name: /Alquiler del piso/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar movimiento' })
  const sheetBox = await sheet.boundingBox()
  const paidBox = await sheet.getByLabel('Lo pagó').boundingBox()
  expect(paidBox!.x + paidBox!.width).toBeLessThanOrEqual(sheetBox!.x + sheetBox!.width)
})

test('says when the month has nothing shared', async ({ page }) => {
  await mockApi(page, {
    ...sharedOn,
    'GET /api/finance/shared': { ...sharedMonth, transactions: [], total_cents: 0 },
  })
  await page.goto('/dinero')
  await expect(page.getByText(/No hay gastos compartidos en noviembre/)).toBeVisible()
})

test('unsharing an expense sends it to count whole again', async ({ page }) => {
  const api = await mockApi(page, {
    ...everything,
    ...sharedOn,
    'GET /api/transactions': [{ ...rent, settled: true }],
    'GET /api/finance/shared': sharedMonth,
  })
  await page.goto('/dinero')
  await page
    .getByRole('button', { name: /Alquiler del piso/ })
    .first()
    .click()
  const sheet = page.getByRole('dialog', { name: 'Editar movimiento' })
  await expect(sheet.getByLabel('Personas')).toHaveValue('3')
  await expect(sheet.getByLabel('Saldado')).toBeChecked()
  await sheet.getByLabel('Gasto compartido').uncheck()
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/transactions/20')).toMatchObject([
    { amount_cents: 90000, split_count: null, paid_by_me: true, settled: false },
  ])
})

// The flat's list (the same module) -------------------------------------------------------------

function flatItem(id: number, title: string, status: string, scope = 'common', notes = '') {
  return { id, title, notes, status, scope }
}

const flatList = [
  flatItem(1, 'Arreglar la persiana', 'todo', 'common', 'La del salón'),
  flatItem(2, 'Turnos de limpieza', 'to_agree'),
  flatItem(3, 'Comprar una lámpara', 'done', 'personal'),
]

test('with the module off, there is no Piso tab, not even by its address', async ({ page }) => {
  const api = await mockApi(page, { ...everything, 'GET /api/flat-items': flatList })
  await page.goto('/dinero?v=piso')
  await expect(page.getByRole('heading', { name: 'Movimientos' })).toBeVisible()
  await expect(page.getByRole('tab', { name: 'Piso' })).toBeHidden()
  await expect(page.getByText('Arreglar la persiana')).toBeHidden()
  expect(api.sent('GET /api/flat-items')).toEqual([])
})

test('shows the flat list by state, each thing personal or common', async ({ page }) => {
  await mockApi(page, { ...sharedOn, 'GET /api/flat-items': flatList })
  await page.goto('/dinero')
  await page.getByRole('tab', { name: 'Piso' }).click()
  await expect(page).toHaveURL(/v=piso/)
  const headings = page.getByRole('heading', { level: 3 })
  await expect(headings).toHaveText(['Por hacer', 'Por acordar', 'Hechas'])
  await expect(
    page.getByRole('button', { name: /Arreglar la persiana.*Común · La del salón/ }),
  ).toBeVisible()
  await expect(page.getByRole('button', { name: /Comprar una lámpara.*Personal/ })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Hecha: Comprar una lámpara' })).toBeChecked()
})

test('adds a thing to the flat list', async ({ page }) => {
  const api = await mockApi(page, sharedOn)
  await page.goto('/dinero?v=piso')
  await expect(page.getByText(/Nada en la lista/)).toBeVisible()
  await page.getByRole('button', { name: 'Añadir a la lista' }).click()
  const sheet = page.getByRole('dialog', { name: 'Añadir a la lista' })
  await sheet.getByLabel('Qué').fill('Turnos de limpieza')
  await sheet.getByLabel('Estado').selectOption('Por acordar')
  await sheet.getByRole('button', { name: 'Añadir', exact: true }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('POST /api/flat-items')).toEqual([
    { title: 'Turnos de limpieza', notes: '', status: 'to_agree', scope: 'common' },
  ])
})

test('edits a thing, changes its state, marks it done and deletes it', async ({ page }) => {
  const api = await mockApi(page, { ...sharedOn, 'GET /api/flat-items': flatList })
  await page.goto('/dinero?v=piso')
  await page.getByRole('button', { name: /Turnos de limpieza/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Editar' })
  await expect(sheet.getByLabel('Qué')).toHaveValue('Turnos de limpieza')
  await sheet.getByLabel('Estado').selectOption('Por hacer')
  await sheet.getByLabel('De quién').selectOption('Personal')
  await sheet.getByRole('button', { name: 'Guardar' }).click()
  await expect(sheet).toBeHidden()
  expect(api.sent('PUT /api/flat-items/2')).toEqual([
    { title: 'Turnos de limpieza', notes: '', status: 'todo', scope: 'personal' },
  ])

  await page.getByRole('checkbox', { name: 'Hecha: Arreglar la persiana' }).check()
  await expect.poll(() => api.sent('PUT /api/flat-items/1')).toHaveLength(1)
  expect(api.sent('PUT /api/flat-items/1')).toEqual([
    { title: 'Arreglar la persiana', notes: 'La del salón', status: 'done', scope: 'common' },
  ])

  await page.getByRole('button', { name: /Comprar una lámpara/ }).click()
  const editing = page.getByRole('dialog', { name: 'Editar' })
  await editing.getByRole('button', { name: 'Eliminar' }).click()
  await editing.getByRole('button', { name: 'Sí, eliminar' }).click()
  await expect.poll(() => api.sent('DELETE /api/flat-items/3')).toHaveLength(1)
})

test('the flat list fits a phone 375 px wide', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 })
  await mockApi(page, { ...sharedOn, 'GET /api/flat-items': flatList })
  await page.goto('/dinero?v=piso')
  await expect(page.getByRole('heading', { name: 'Lista del piso' })).toBeVisible()
  const width = await page.evaluate<number>('document.documentElement.scrollWidth')
  expect(width).toBeLessThanOrEqual(375)
})
