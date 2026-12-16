// The functions given to `page.evaluate` run in the page: they use the browser's types.
/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test'

import { emptyToday, mockApi, NOW, TODAY, user } from './api.ts'

// The built app with its service worker (src/sw.ts), in the project `installed`: the only tests
// that run against `vite build`, because the worker does not exist in development. Opening the
// app again without a connection needs it, so what the device keeps of a person (src/offline/)
// is tested here too.

const task = {
  id: 7,
  title: 'Renovar el abono',
  notes: '',
  due_on: TODAY,
  done: false,
  done_at: null,
  repeat: null,
}

const line = {
  key: 'lentejas|g',
  name: 'Lentejas',
  unit: 'g',
  needed: 180,
  in_pantry: null,
  to_buy: 180,
  covered: false,
  recipes: ['Lentejas con verduras'],
  checked: false,
  section_id: null,
}

const ANSWERS = {
  'GET /api/today': { ...emptyToday, tasks: [task], open_task_count: 1 },
  'GET /api/shopping/*': {
    week_start: TODAY,
    lines: [line],
    extras: [],
    sections: [],
    groups: [{ section_id: null, name: 'Sin sección', lines: [line], extras: [] }],
  },
}

const GATE = 'Sin conexión. Abre Enver con conexión para poder entrar.'

/** Waits until the worker has stored the app and taken over the page. */
async function workerReady(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (navigator.serviceWorker.controller) return
    await new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
    )
  })
}

/** Opens the app with a connection, signed in, and waits for the worker. */
async function install(page: Page) {
  const api = await mockApi(page, ANSWERS)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  await workerReady(page)
  return api
}

/** What the device keeps of the person's data, as text ('' when it keeps nothing). */
function kept(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const opening = indexedDB.open('enver')
        opening.onerror = () => resolve('')
        opening.onsuccess = () => {
          const db = opening.result
          if (!db.objectStoreNames.contains('device')) return resolve('')
          const reading = db.transaction('device').objectStore('device').get('copy')
          reading.onsuccess = () => resolve(JSON.stringify(reading.result ?? ''))
          reading.onerror = () => resolve('')
        }
      }),
  )
}

/** Waits until what is on screen has been written to the device. */
async function saved(page: Page) {
  await expect.poll(() => kept(page)).toContain('Renovar el abono')
  await expect.poll(() => kept(page)).toContain('Lentejas')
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

test('opens again without a connection, with what was last seen', async ({ page }) => {
  const api = await install(page)
  await saved(page)
  const failed: string[] = []
  page.on('requestfailed', (request) => failed.push(new URL(request.url()).pathname))

  await api.offline(true)
  await page.reload()

  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Sin conexión' })).toBeVisible()
  // Nothing the app is made of was missing: only the API did not answer.
  expect(failed.filter((path) => !path.startsWith('/api/'))).toEqual([])

  // The shopping list too, at its own address, though its tab was never opened.
  await page.goto('/comida?v=compra')
  await expect(page.getByRole('checkbox', { name: 'Lentejas' })).toBeVisible()
})

test('opened the next day without a connection, shows that day', async ({ page }) => {
  const api = await install(page)
  await saved(page)
  // Tomorrow's day was asked for ahead, with today's.
  await expect.poll(() => kept(page)).toContain('2026-12-01')

  await api.offline(true)
  await page.clock.setFixedTime(new Date(NOW.getTime() + 24 * 60 * 60 * 1000))
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  await expect(page.getByText('No se han podido cargar los datos')).toBeHidden()
})

test('a tick made without a connection is still there after opening again, and is sent when it is back', async ({
  page,
}) => {
  const api = await install(page)
  await saved(page)
  await api.offline(true)
  await page.getByRole('checkbox', { name: 'Renovar el abono' }).check()
  const waiting = page.getByRole('status').filter({ hasText: 'por enviar' })
  await expect(waiting).toContainText('1 cambio por enviar')

  // The phone closed the app; it is opened again, still without a connection.
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeChecked()
  await expect(waiting).toContainText('1 cambio por enviar')

  await api.offline(false)
  await expect.poll(() => api.sent('PUT /api/tasks/7/done')).toEqual([{ done: true }])
  await expect(waiting).toBeHidden()
})

test('tells someone who never signed in to open it with a connection', async ({ page }) => {
  const api = await mockApi(page)
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Not signed in.' } }),
  )
  await page.goto('/')
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
  await workerReady(page)

  await page.unroute('**/api/auth/me')
  await api.offline(true)
  await page.reload()
  // The app itself is there: it is the sign-in gate that speaks, not the browser's error page.
  await expect(page.getByRole('alert')).toHaveText(GATE)
})

test('keeps nothing of a person after they sign out', async ({ page }) => {
  const api = await install(page)
  await saved(page)
  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
  await expect.poll(() => kept(page)).not.toContain('Renovar el abono')

  await api.offline(true)
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText(GATE)
})

test('keeps nothing of a person once the server says their session is over', async ({ page }) => {
  const api = await install(page)
  await saved(page)
  await page.route('**/api/events*', (route) =>
    route.fulfill({ status: 401, json: { detail: 'Not signed in.' } }),
  )
  await page.getByRole('link', { name: 'Agenda' }).first().click()
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
  await expect.poll(() => kept(page)).not.toContain('Renovar el abono')

  await api.offline(true)
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText(GATE)
})

test('erases what was kept for one account when another opens the app', async ({ page }) => {
  const api = await install(page)
  await saved(page)

  // The browser's session now belongs to someone else.
  api.answer('GET /api/auth/me', { ...user, id: 2, email: 'bob@example.com' })
  api.answer('GET /api/today', { ...emptyToday, display_name: 'Bob' })
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Buenos días, Bob' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeHidden()
  await expect.poll(() => kept(page)).toContain('Bob')
  expect(await kept(page)).not.toContain('Renovar el abono')

  await api.offline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Buenos días, Bob' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeHidden()
})

test('erases one account from a window left open when another signs in elsewhere', async ({
  page,
}) => {
  const api = await install(page)
  // Something of Ada's that no screen will be showing, and so nothing asks for again.
  api.answer('GET /api/pantry', [
    { id: 1, name: 'Garbanzos', quantity: 500, unit: 'g', note: '', updated_at: NOW.toISOString() },
  ])
  await page.getByRole('link', { name: 'Comida' }).first().click()
  await page.getByRole('tab', { name: 'Despensa' }).click()
  await expect(page.getByText('Garbanzos')).toBeVisible()
  await page.getByRole('link', { name: 'Hoy' }).first().click()
  await saved(page)
  await expect.poll(() => kept(page)).toContain('Garbanzos')

  // Another window of this browser: Ada signed out and Bob signed in, so the session and the
  // device are now Bob's. This window still shows Ada's day.
  const bob = { ...user, id: 2, email: 'bob@example.com' }
  await page.evaluate(
    ([session]) =>
      new Promise<void>((resolve) => {
        const opening = indexedDB.open('enver')
        opening.onsuccess = () => {
          const transaction = opening.result.transaction('device', 'readwrite')
          transaction.objectStore('device').put(session, 'session')
          transaction.oncomplete = () => resolve()
        }
      }),
    [{ user: bob, checkedAt: NOW.getTime() }],
  )
  api.answer('GET /api/auth/me', bob)
  api.answer('GET /api/today', { ...emptyToday, display_name: 'Bob' })

  // Later the window comes back to the front and asks the server who is signed in.
  await page.clock.setFixedTime(new Date(NOW.getTime() + 2 * 60 * 60 * 1000))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

  await expect(page.getByRole('heading', { name: 'Buenos días, Bob' })).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Renovar el abono' })).toBeHidden()
  await expect.poll(() => kept(page)).toContain('Bob')
  expect(await kept(page)).not.toContain('Renovar el abono')
  expect(await kept(page)).not.toContain('Garbanzos')
})

test('finishes at the next start an erase that could not be done', async ({ page }) => {
  const api = await install(page)
  await saved(page)
  // What signing out leaves behind when the device's storage fails: the mark, and the data.
  await page.evaluate(() => localStorage.setItem('enver:forgotten', '1'))

  await api.offline(true)
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText(GATE)
  await expect.poll(() => kept(page)).not.toContain('Renovar el abono')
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

test('shows the pictures of a routine without a connection, after a visit with one', async ({
  page,
}) => {
  const squat = {
    id: 'Barbell_Squat',
    name: 'Sentadilla con barra',
    name_en: 'Barbell Squat',
    primary_muscles: ['cuádriceps'],
    secondary_muscles: [],
    equipment: 'barra',
    level: 'principiante',
    category: 'fuerza',
    images: ['/exercises/Barbell_Squat/0.webp', '/exercises/Barbell_Squat/1.webp'],
    steps: ['Colócate.', 'Baja y sube.'],
    common_rank: 2,
  }
  const routine = {
    id: 1,
    name: 'Piernas',
    notes: '',
    weekdays: [1],
    target_minutes: 30,
    paused: false,
    pause_note: '',
    position: 0,
    exercises: [
      {
        name: 'Sentadilla',
        catalog_id: squat.id,
        sets: 3,
        reps: '8',
        load: '',
        rest_seconds: 60,
        notes: '',
      },
    ],
  }
  const api = await mockApi(page, {
    ...ANSWERS,
    'GET /api/routines': [routine],
    'GET /api/exercises': [squat],
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
  await workerReady(page)
  // Asked ahead and kept, though the workout was never opened.
  await expect
    .poll(() => stored(page), { timeout: 15_000 })
    .toEqual(expect.arrayContaining(squat.images))
  // Only the routine's: never the whole catalog.
  expect((await stored(page)).filter((path) => path.startsWith('/exercises/'))).toEqual(
    squat.images,
  )
  // The routine and the catalog are in the copy kept on the device too.
  await expect.poll(() => kept(page)).toContain('Piernas')
  await expect.poll(() => kept(page)).toContain('Baja y sube.')

  await api.offline(true)
  await page.goto('/deporte?entreno=1')
  const screen = page.getByRole('dialog', { name: 'Entreno: Piernas' })
  await expect(screen.getByRole('heading', { name: 'Sentadilla' })).toBeVisible()
  const pictures = screen.locator('img[src^="/exercises/"]')
  await expect(pictures).not.toHaveCount(0)
  for (const picture of await pictures.all()) {
    await expect
      .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0)
  }

  // Which pictures were kept tells the person's routines: signing out forgets them.
  await api.offline(false)
  await page.goto('/ajustes')
  await page.getByRole('button', { name: 'Cerrar sesión' }).click()
  await expect(page.getByRole('form', { name: 'Iniciar sesión' })).toBeVisible()
  await expect
    .poll(async () => (await stored(page)).filter((path) => path.startsWith('/exercises/')))
    .toEqual([])
})

/**
 * A new worker takes over the open page, as after a deploy. The preview serves one build, so the
 * new worker is the same script under another address: for the browser, another version.
 */
async function newWorkerTakesOver(page: Page) {
  await page.evaluate(async () => {
    const taken = new Promise((resolve) =>
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true }),
    )
    await navigator.serviceWorker.register('/sw.js?another-version', { updateViaCache: 'none' })
    await taken
  })
}

/** The app goes to the background (a phone's other app, or its locked screen). */
async function hide(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

/** Marks the running page: the mark is gone once it has reloaded. */
async function mark(page: Page) {
  await page.evaluate(() => Object.assign(window, { enverMark: true }))
}

const marked = (page: Page) => page.evaluate(() => 'enverMark' in window)

test('moves to a new version by itself when the app goes to the background', async ({ page }) => {
  await install(page)
  await mark(page)
  // The first worker taking over is not a new version: nothing reloads.
  await hide(page)
  expect(await marked(page)).toBe(true)

  await newWorkerTakesOver(page)
  await mark(page)
  await Promise.all([page.waitForEvent('load'), hide(page)])
  expect(await marked(page)).toBe(false)
  await expect(page.getByRole('heading', { name: 'Buenos días, Ada' })).toBeVisible()
})

test('waits for a form to close before moving to a new version', async ({ page }) => {
  await install(page)
  await newWorkerTakesOver(page)
  await mark(page)

  await page.getByRole('button', { name: 'Añadir' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await hide(page)
  await page.waitForTimeout(300)
  expect(await marked(page)).toBe(true)

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await Promise.all([page.waitForEvent('load'), hide(page)])
  expect(await marked(page)).toBe(false)
})
