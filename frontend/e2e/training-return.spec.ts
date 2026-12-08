import { expect, test, type Page } from '@playwright/test'

import { mockApi } from './api.ts'
import {
  aboveBar,
  catalog,
  device,
  gym,
  IPHONE,
  later,
  open,
  plank,
  press,
  progress,
  recordDevice,
  wake,
} from './guided.ts'

// Back to Enver after the iPhone's timer opened the Shortcuts app (#128): the app opened again,
// or reloaded, in the middle of a rest is on the guided workout at once, and coming back to view
// without a reload catches up with the clock.

/**
 * Notes every page heading painted on top outside the workout, frame by frame from the first one,
 * except the app's own loading screen while it asks who is signed in.
 */
async function recordHeadings(page: Page) {
  await page.addInitScript(`
    window.__headings = []
    const look = () => {
      for (const heading of document.querySelectorAll('h1')) {
        const text = heading.textContent ?? ''
        if (heading.closest('dialog') || text.startsWith('Enver')) continue
        const box = heading.getBoundingClientRect()
        if (box.width === 0 || box.height === 0) continue
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        if (heading.contains(top) && !window.__headings.includes(text)) window.__headings.push(text)
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  `)
}
const headings = (page: Page) => page.evaluate<string[]>('window.__headings')

async function mockGym(page: Page, routine: object = gym) {
  await mockApi(page, {
    'GET /api/routines': [routine],
    'GET /api/routines/1/progress': progress,
    'GET /api/exercises': catalog,
  })
}

/** Two sets of the bench press ticked: its rest of 90 s runs from the second. */
async function twoSetsAndRest(page: Page, routine: object = gym) {
  const screen = await open(page, routine)
  for (const number of [1, 2]) {
    await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
  }
  await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
  return screen
}

const workout = (page: Page) => page.getByRole('dialog', { name: 'Entreno: Fuerza A' })

test.describe('back to the guided workout', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  test('opens on it in a rest, in the same exercise, with what is really left', async ({
    page,
  }) => {
    await recordHeadings(page)
    await twoSetsAndRest(page)
    // Half a minute in the Shortcuts app; the app opens again on its start page.
    await page.clock.setFixedTime(later(30))
    await page.goto('/')
    const screen = workout(page)
    await expect(screen).toBeVisible()
    await expect(page).toHaveURL(/\/deporte\?entreno=1$/)
    await expect(screen.getByRole('heading', { name: 'Press banca' })).toBeVisible()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:00' })).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Serie 2', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // No other screen showed first.
    expect(await headings(page)).toEqual([])
  })

  for (const height of [667, 553]) {
    test(`shows the next set above the rest's bar after a reload (375×${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height })
      let screen = await twoSetsAndRest(page)
      await page.reload()
      screen = workout(page)
      await expect(screen.getByRole('timer')).toBeVisible()
      const next = screen.getByRole('button', { name: 'Serie 3', exact: true })
      await expect(next).toBeVisible()
      await expect(async () => aboveBar(screen, next)).toPass()

      // The same when opened again from the start page.
      await page.goto('/')
      screen = workout(page)
      await expect(screen.getByRole('timer')).toBeVisible()
      await expect(async () => aboveBar(screen, next)).toPass()
    })
  }

  test('shows the next set above the bar after «Salir» and «Seguir»', async ({ page }) => {
    let screen = await twoSetsAndRest(page)
    await screen.getByRole('button', { name: 'Salir' }).click()
    await expect(screen).toBeHidden()
    await page.getByRole('tab', { name: 'Rutinas' }).click()
    await page.getByText('Fuerza A').click()
    await page.getByRole('button', { name: 'Seguir' }).click()
    screen = workout(page)
    const next = screen.getByRole('button', { name: 'Serie 3', exact: true })
    await expect(next).toBeVisible()
    await expect(async () => aboveBar(screen, next)).toPass()
  })

  test('does not open it by itself without a rest running', async ({ page }) => {
    const screen = await twoSetsAndRest(page)
    await screen.getByRole('button', { name: 'Saltar' }).click()
    await expect(screen.getByRole('timer')).toHaveCount(0)
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page).toHaveURL(/\/$/)
    await expect(workout(page)).toHaveCount(0)
  })

  test('does not open a rest that is over, nor one of a workout left days ago', async ({
    page,
  }) => {
    await twoSetsAndRest(page)
    await page.clock.setFixedTime(later(5 * 60))
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(workout(page)).toHaveCount(0)

    await page.clock.setFixedTime(later(3 * 24 * 3600))
    await page.goto('/agenda')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(workout(page)).toHaveCount(0)
  })

  test('lets «Salir» leave in a rest, and does not pull back on any screen', async ({ page }) => {
    const screen = await twoSetsAndRest(page)
    await screen.getByRole('button', { name: 'Salir' }).click()
    await expect(screen).toBeHidden()
    await page.getByRole('link', { name: 'Hoy' }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.getByRole('link', { name: 'Agenda' }).click()
    await expect(page).toHaveURL(/\/agenda$/)
    await expect(workout(page)).toHaveCount(0)
    // Nor when the app is opened again in the same rest.
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(workout(page)).toHaveCount(0)

    // A rest started after coming back brings the person back again.
    await page.goto('/deporte?entreno=1')
    await workout(page).getByRole('button', { name: 'Marcar serie 3' }).click()
    await expect(workout(page).getByRole('timer')).toBeVisible()
    await page.goto('/')
    await expect(workout(page).getByRole('timer')).toBeVisible()
  })

  test('catches up at once when back in view, and does not ring late for a rest over', async ({
    page,
  }) => {
    await recordDevice(page)
    const screen = await twoSetsAndRest(page)
    // Back from the browser's page cache, without a reload.
    await page.clock.setFixedTime(later(40))
    await page.evaluate("window.dispatchEvent(new Event('pageshow'))")
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:50' })).toBeVisible()
    // Back from another app two minutes after the rest ended.
    await wake(page, later(90 + 120))
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado hace 2 min')
    await expect(screen.getByRole('timer')).toHaveCount(0)
    expect((await device(page)).tones).toBe(0)
  })
})

test.describe('back to the workout with the iPhone timer', () => {
  test.use({ userAgent: IPHONE, viewport: { width: 390, height: 800 } })

  test('opens on it again without starting the shortcut again', async ({ page }) => {
    await recordDevice(page)
    await page.addInitScript(`
      localStorage.setItem('enver:temporizador-iphone', JSON.stringify({ on: true, name: '' }))
    `)
    await mockGym(page)
    await page.goto('/deporte?entreno=1')
    const screen = workout(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    expect((await device(page)).opened).toHaveLength(1)
    await page.clock.setFixedTime(later(20))
    await page.goto('/')
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:10' })).toBeVisible()
    expect((await device(page)).opened).toEqual([])
  })

  test('keeps the timer button done after a set by time, without offering it again', async ({
    page,
  }) => {
    await recordDevice(page)
    await page.addInitScript(`
      localStorage.setItem('enver:temporizador-iphone', JSON.stringify({ on: true, name: '' }))
    `)
    await mockGym(page, { ...gym, exercises: [plank, press] })
    await page.goto('/deporte?entreno=1')
    const screen = workout(page)
    await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
    await wake(page, later(30))
    const phone = screen.getByRole('button', { name: 'Temporizador del iPhone' })
    await phone.click()
    expect((await device(page)).opened).toHaveLength(1)
    await expect(phone).toBeDisabled()

    await page.clock.setFixedTime(later(36))
    await page.goto('/')
    await expect(screen.getByRole('timer')).toBeVisible()
    await expect(phone).toBeDisabled()
    expect((await device(page)).opened).toEqual([])
  })
})

test.describe('back to the guided workout, when things go wrong', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  /** Answers `/api/routines` with `answer` from now on, and counts the requests. */
  async function routinesAnswer(page: Page, answer: 'error' | 'no network' | 'hang') {
    const count = { calls: 0 }
    await page.route(
      (url) => url.pathname === '/api/routines',
      async (route) => {
        count.calls += 1
        if (answer === 'error') return route.fulfill({ status: 500, json: { detail: 'Fallo' } })
        if (answer === 'no network') return route.abort('internetdisconnected')
        // Never answers.
        await new Promise(() => undefined)
      },
    )
    return count
  }

  for (const answer of ['error', 'no network'] as const) {
    test(`shows Deporte, its error and the navigation when the routine does not load (${answer})`, async ({
      page,
    }) => {
      await twoSetsAndRest(page)
      const count = await routinesAnswer(page, answer)
      await page.goto('/')
      await expect(page.getByRole('heading', { name: 'Deporte', level: 1 })).toBeVisible()
      await expect(page.getByRole('alert').first()).toBeVisible()
      await expect(page.getByRole('link', { name: 'Hoy' })).toBeVisible()
      // No loop of requests: the first try, its one retry and the views that read it.
      await page.waitForTimeout(3000)
      expect(count.calls).toBeLessThanOrEqual(6)
      await page.getByRole('link', { name: 'Hoy' }).click()
      await expect(page).toHaveURL(/\/$/)
    })
  }

  test('covers the screen only for a moment while the routine hangs', async ({ page }) => {
    await twoSetsAndRest(page)
    await routinesAnswer(page, 'hang')
    await page.goto('/')
    // Within a second the page, its loading and the navigation are there.
    await expect(page.getByRole('heading', { name: 'Deporte', level: 1 })).toBeVisible({
      timeout: 1500,
    })
    await expect(page.getByRole('link', { name: 'Hoy' })).toBeVisible()
  })

  test('does not take anyone to a routine that no longer exists', async ({ page }) => {
    await twoSetsAndRest(page)
    // The routine deleted elsewhere while its rest runs.
    await page.route(
      (url) => url.pathname === '/api/routines',
      (route) => route.fulfill({ json: [{ ...gym, id: 2, name: 'Otra' }] }),
    )
    // Back on the page that was opened, with nothing to show of the routine.
    await page.goto('/')
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // An address naming it drops it too, and stays in Deporte.
    await page.goto('/deporte?v=rutinas&entreno=1')
    await expect(page).toHaveURL(/\/deporte\?v=rutinas$/)
    await expect(page.getByRole('heading', { name: 'Deporte', level: 1 })).toBeVisible()
    // Nor again later, in the same rest.
    await page.goto('/agenda')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page).toHaveURL(/\/agenda$/)
  })

  test('leaves alone an address that asks for a workout', async ({ page }) => {
    await twoSetsAndRest(page)
    await page.route(
      (url) => url.pathname === '/api/routines',
      (route) => route.fulfill({ json: [gym, { ...gym, id: 2, name: 'Fuerza B' }] }),
    )
    await page.goto('/deporte?entreno=2')
    await expect(page.getByRole('dialog', { name: 'Entreno: Fuerza B' })).toBeVisible()
    await expect(page).toHaveURL(/\/deporte\?entreno=2$/)
  })

  test('keeps the tab of Deporte, and «Salir» goes back to it', async ({ page }) => {
    await mockGym(page)
    await page.goto('/deporte?v=rutinas&entreno=1')
    for (const number of [1, 2]) {
      await workout(page)
        .getByRole('button', { name: `Marcar serie ${number}` })
        .click()
    }
    await page.goto('/deporte?v=rutinas')
    await expect(workout(page).getByRole('timer')).toBeVisible()
    await expect(page).toHaveURL(/\/deporte\?v=rutinas&entreno=1$/)
    await workout(page).getByRole('button', { name: 'Salir' }).click()
    await expect(page).toHaveURL(/\/deporte\?v=rutinas$/)
    await expect(page.getByRole('tab', { name: 'Rutinas' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  test('«Salir» goes to the page that was asked for, when the app brought the workout', async ({
    page,
  }) => {
    await twoSetsAndRest(page)
    await page.goto('/agenda?v=tareas')
    await expect(workout(page).getByRole('timer')).toBeVisible()
    await workout(page).getByRole('button', { name: 'Salir' }).click()
    await expect(page).toHaveURL(/\/agenda\?v=tareas$/)
    await expect(workout(page)).toHaveCount(0)
  })
})

test.describe('the end of a rest, in sight or not', () => {
  test.use({ viewport: { width: 375, height: 667 } })

  /** The page told it is out of sight, as a tab behind or another app in front would. */
  async function hide(page: Page) {
    await page.evaluate(`
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    `)
  }
  async function show(page: Page) {
    await page.evaluate(`
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false })
      document.dispatchEvent(new Event('visibilitychange'))
    `)
  }

  test('rings once on time in a page behind whose clock keeps running', async ({ page }) => {
    await recordDevice(page)
    const screen = await twoSetsAndRest(page)
    await hide(page)
    // Its clock looks every second: the end is seen on time.
    await page.clock.setFixedTime(later(90.3))
    await expect.poll(async () => (await device(page)).vibrations.length).toBe(1)
    expect((await device(page)).tones).toBeGreaterThan(0)
    await page.waitForTimeout(2500)
    expect((await device(page)).vibrations).toHaveLength(1)
    await show(page)
    await expect(screen.getByRole('alert')).toContainText('Descanso terminado')
    expect((await device(page)).vibrations).toHaveLength(1)
  })

  for (const seconds of [3, 8, 120]) {
    test(`does not ring on coming back ${seconds} s after an end it could not see`, async ({
      page,
    }) => {
      await recordDevice(page)
      const screen = await twoSetsAndRest(page)
      await hide(page)
      // A page that could not run (an iPhone in another app) sees the end only when back.
      await page.clock.setFixedTime(later(90 + seconds))
      await show(page)
      await page.evaluate("window.dispatchEvent(new Event('pageshow'))")
      await expect(screen.getByRole('alert')).toContainText('Descanso terminado hace')
      await page.waitForTimeout(1500)
      expect((await device(page)).tones).toBe(0)
      expect((await device(page)).vibrations).toEqual([])
    })
  }
})
