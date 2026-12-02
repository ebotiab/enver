// The functions given to `page.evaluate` run in the page: they use the browser's types.
/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'

import { mockApi } from './api.ts'

// The built app with its service worker (src/sw.ts), in the project `installed`: the only tests
// that run against `vite build`, because the worker does not exist in development.

/** Opens the app with a connection and waits until the worker has stored it and taken over. */
async function install(page: Page, path = '/') {
  // The build asks for Vercel's analytics script, which only Vercel serves.
  await page.route('**/_vercel/**', (route) => route.abort())
  const api = await mockApi(page)
  await page.goto(path)
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (navigator.serviceWorker.controller) return
    await new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
    )
  })
  return api
}

/** Every address the worker has stored, in every cache. */
function stored(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const paths: string[] = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) paths.push(new URL(request.url).pathname)
    }
    return paths.toSorted()
  })
}

test('opens again without a connection', async ({ page }) => {
  const api = await install(page)
  const failed: string[] = []
  page.on('requestfailed', (request) => failed.push(new URL(request.url()).pathname))

  await api.offline(true)
  await page.reload()

  // The app itself is there: it is the sign-in gate that speaks, not the browser's error page.
  await expect(page.getByRole('alert')).toHaveText(
    'Sin conexión. Abre Enver con conexión para poder entrar.',
  )
  await expect(page.getByRole('heading', { name: 'Enver' })).toBeVisible()
  // Nothing the app is made of was missing: only the API and the analytics did not answer.
  expect(
    failed.filter((path) => !path.startsWith('/api/') && !path.startsWith('/_vercel/')),
  ).toEqual([])
})

test('opens any address of the app without a connection', async ({ page }) => {
  const api = await install(page)
  await api.offline(true)
  await page.goto('/comida?v=compra')
  await expect(page.getByRole('alert')).toHaveText(
    'Sin conexión. Abre Enver con conexión para poder entrar.',
  )
})

test('keeps the app and nothing of the API', async ({ page }) => {
  const api = await install(page)
  const before = api.sent('GET /api/today').length
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  // The worker let the request through: the test's own answer was asked again.
  expect(api.sent('GET /api/today').length).toBeGreaterThan(before)

  const paths = await stored(page)
  expect(paths).toContain('/')
  expect(paths.some((path) => path.endsWith('.js'))).toBe(true)
  expect(paths.some((path) => path.endsWith('.woff2'))).toBe(true)
  expect(
    paths.filter((path) => path !== '/' && path !== '/icon.svg' && !path.startsWith('/assets/')),
  ).toEqual([])
})

test('asks the network for the page first, and uses the stored one only without it', async ({
  page,
}) => {
  const api = await install(page)
  // The stored page is replaced by another, to tell the two apart.
  await page.evaluate(async () => {
    const [name] = await caches.keys()
    const cache = await caches.open(name!)
    const headers = { 'content-type': 'text/html; charset=utf-8' }
    await cache.put('/', new Response('<h1>Página guardada</h1>', { headers }))
  })

  // With a connection the network's page is shown: a new deploy reaches the phone.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()

  await api.offline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Página guardada' })).toBeVisible()
})
