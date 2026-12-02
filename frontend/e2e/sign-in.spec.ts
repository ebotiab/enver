import { expect, test, type Page } from '@playwright/test'

import { mockApi, user } from './api.ts'

// The test answers /api itself: it checks the form and what it shows. The sign-in rules
// (passwords, cookies, attempts) are pytest's job, in backend/tests/test_auth.py.
async function signedOut(page: Page, answers: Record<string, unknown> = {}) {
  const api = await mockApi(page, answers)
  // Registered after mockApi's catch-all, so it answers first.
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Not signed in.' } }),
  )
  return api
}

async function fillAndSubmit(page: Page) {
  await page.getByLabel('Correo').fill(user.email)
  await page.getByLabel('Contraseña').fill('correct horse battery staple')
  await page.getByRole('button', { name: 'Entrar' }).click()
}

test('signs in and shows today', async ({ page }) => {
  const api = await signedOut(page, { 'POST /api/auth/login': user })
  await page.goto('/')
  await fillAndSubmit(page)
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  expect(api.sent('POST /api/auth/login')).toEqual([
    { email: user.email, password: 'correct horse battery staple' },
  ])
})

test('shows the name as the heading of the sign-in screen', async ({ page }) => {
  await signedOut(page)
  await page.goto('/')
  // The E is drawn, not typed: the name people and screen readers get is still the whole word.
  await expect(page.getByRole('heading', { name: 'Enver', exact: true })).toBeVisible()
})

test('says so when the password is wrong', async ({ page }) => {
  await signedOut(page)
  await page.route('**/api/auth/login', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Wrong email or password.' } }),
  )
  await page.goto('/')
  await fillAndSubmit(page)
  await expect(page.getByRole('alert')).toHaveText('El correo o la contraseña no son correctos.')
})

test('says so when the API does not answer', async ({ page }) => {
  await mockApi(page)
  await page.route('**/api/auth/me', (route) => route.fulfill({ status: 503, json: {} }))
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('El servidor no responde')
})

test('says so when there is no connection', async ({ page }) => {
  await mockApi(page)
  await page.route('**/api/auth/me', (route) => route.abort('internetdisconnected'))
  await page.goto('/')
  await expect(page.getByRole('alert')).toHaveText(
    'Sin conexión. Abre Enver con conexión para poder entrar.',
  )
})

test('asks again by itself when the connection comes back', async ({ page }) => {
  await mockApi(page)
  await page.route('**/api/auth/me', (route) => route.abort('internetdisconnected'))
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Sin conexión')

  // An installed app has no reload button: it must not stay on the message.
  await page.unroute('**/api/auth/me')
  await page.context().setOffline(true)
  await page.context().setOffline(false)
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
})

test('signs out from settings', async ({ page }) => {
  const api = await mockApi(page)
  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
  expect(api.sent('POST /api/auth/logout')).toHaveLength(1)
})
