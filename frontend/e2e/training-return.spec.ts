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
