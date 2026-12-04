import { expect, test, type Locator, type Page } from '@playwright/test'

import { mockApi, NOW } from './api.ts'

// The rest between sets of the guided workout as a ring that can be moved, its end, the sets that
// are a time, and the iPhone's own timer started through a shortcut. The clock is the test's
// (mockApi fixes it at NOW): `wake` moves it as a phone that slept would.

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip'
const press = {
  name: 'Press banca',
  sets: 4,
  reps: '8-10',
  load: '40 kg',
  rest_seconds: 90,
  notes: '',
  catalog_id: BENCH,
}
const plank = { name: 'Plancha', sets: 2, reps: '30 s', load: '', rest_seconds: 20, notes: '' }
const gym = {
  id: 1,
  name: 'Fuerza A',
  notes: '',
  weekdays: [1, 3, 5],
  target_minutes: 45,
  paused: false,
  pause_note: '',
  position: 0,
  exercises: [press, plank],
}
const catalog = [
  {
    id: BENCH,
    name: 'Press de banca',
    name_en: 'Barbell Bench Press',
    primary_muscles: ['pecho'],
    secondary_muscles: [],
    equipment: 'barra',
    level: 'principiante',
    category: 'fuerza',
    images: [`/exercises/${BENCH}/0.webp`, `/exercises/${BENCH}/1.webp`],
    steps: ['Colócate.', 'Haz el movimiento y vuelve.'],
    common_rank: 1,
  },
]
const progress = [
  {
    exercise: 'Press banca',
    last: { day: '2026-11-27', sets: [{ reps: 10, load_kg: 37.5 }] },
    history: [{ day: '2026-11-27', load_kg: 37.5 }],
  },
  { exercise: 'Plancha', last: null, history: [] },
]
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000)

/** Moves the clock and tells the page it is back in view, as a phone that slept would. */
async function wake(page: Page, at: Date) {
  await page.clock.setFixedTime(at)
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
}

/** Counts the beeps and vibrations, and keeps the apps opened by address instead of opening them. */
async function recordDevice(page: Page) {
  // A string, not a function: these files are checked without the browser's types.
  await page.addInitScript(`
    window.__device = { vibrations: [], tones: 0, opened: [] }
    navigator.vibrate = (pattern) => { window.__device.vibrations.push(pattern); return true }
    const Real = window.AudioContext
    window.AudioContext = class extends Real {
      createOscillator() {
        const tone = super.createOscillator()
        const start = tone.start.bind(tone)
        tone.start = (...args) => { window.__device.tones += 1; return start(...args) }
        return tone
      }
    }
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.href.startsWith('shortcuts:')) { window.__device.opened.push(this.href); return }
      return click.call(this)
    }
  `)
}
const device = (page: Page) =>
  page.evaluate<{ vibrations: number[][]; tones: number; opened: string[] }>('window.__device')

async function open(page: Page, routine: object = gym) {
  await mockApi(page, {
    'GET /api/routines': [routine],
    'GET /api/routines/1/progress': progress,
    'GET /api/exercises': catalog,
  })
  await page.goto('/deporte?entreno=1')
  return page.getByRole('dialog', { name: /^Entreno: / })
}

/** Whether a thing lies whole above the bar at the bottom, and below the top of the screen. */
async function aboveBar(screen: Locator, thing: Locator) {
  const box = await thing.boundingBox()
  const bar = await screen.locator('footer').boundingBox()
  expect(box?.y ?? -1).toBeGreaterThanOrEqual(0)
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)
}

test.describe('the rest between sets', () => {
  test('moves by 15 s, keeps it after a reload, and −15 s ends it when less is left', async ({
    page,
  }) => {
    await recordDevice(page)
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
    await screen.getByRole('button', { name: '+15 s' }).click()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:45' })).toBeVisible()
    await screen.getByRole('button', { name: '−15 s' }).click()
    await screen.getByRole('button', { name: '−15 s' }).click()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:15' })).toBeVisible()

    await page.reload()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:15' })).toBeVisible()
    await wake(page, later(65))
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:10' })).toBeVisible()
    await screen.getByRole('button', { name: '−15 s' }).click()
    await expect(screen.getByRole('timer')).toHaveCount(0)
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado')
    // Ended by hand: nothing rings.
    expect((await device(page)).tones).toBe(0)
  })

  test('rings longer than three beeps and says so in big when it is over', async ({ page }) => {
    await recordDevice(page)
    const screen = await open(page)
    // The tap that ticks the set is the one that lets the page make sound later.
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await wake(page, later(91))
    const over = screen.getByRole('alert')
    await expect(over).toHaveText('Descanso terminado')
    expect((await over.boundingBox())?.height).toBeGreaterThanOrEqual(48)
    const asked = await device(page)
    expect(asked.tones).toBeGreaterThan(3)
    expect(asked.vibrations[0]?.length).toBeGreaterThan(5)
  })

  test('says how long ago it ended when that was out of sight', async ({ page }) => {
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    // Two minutes after its end, back from another app.
    await wake(page, later(90 + 125))
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado hace 2 min')

    // The same after the screen was closed and opened again.
    await screen.getByRole('button', { name: 'Marcar serie 2' }).click()
    await expect(screen.getByRole('timer')).toBeVisible()
    await page.clock.setFixedTime(later(90 + 125 + 90 + 300))
    await page.reload()
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado hace 5 min')
  })

  test('brings the next set into view above the bar on going back to an exercise', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const screen = await open(page, { ...gym, exercises: [{ ...press, sets: 6 }, plank] })
    for (const number of [1, 2, 3, 4]) {
      await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
    }
    await screen.getByRole('button', { name: 'Saltar' }).click()
    await screen.getByRole('button', { name: 'Siguiente' }).click()
    await expect(screen.getByRole('heading', { name: 'Plancha' })).toBeVisible()
    await screen.getByRole('button', { name: 'Anterior' }).click()
    const next = screen.getByRole('button', { name: 'Serie 5', exact: true })
    await expect(async () => aboveBar(screen, next)).toPass()
  })

  for (const height of [667, 553]) {
    test(`fits the ring, its buttons and the next set without scrolling (375×${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 375, height })
      const screen = await open(page)
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      const ring = screen.getByRole('timer', { name: /^Descanso/ })
      await expect(ring).toBeInViewport({ ratio: 1 })
      const digits = ring.getByText('1:30')
      const size = await digits.evaluate((one) => parseFloat(getComputedStyle(one).fontSize))
      expect(size).toBeGreaterThanOrEqual(40)
      const boxes = []
      for (const name of ['−15 s', '+15 s', 'Saltar']) {
        const button = screen.getByRole('button', { name, exact: true })
        await expect(button).toBeInViewport({ ratio: 1 })
        const box = await button.boundingBox()
        expect(box?.height).toBeGreaterThanOrEqual(44)
        boxes.push(box!)
      }
      // Apart enough not to hit one for another.
      expect(boxes[1]!.x - (boxes[0]!.x + boxes[0]!.width)).toBeGreaterThanOrEqual(8)
      expect(boxes[2]!.y - (boxes[0]!.y + boxes[0]!.height)).toBeGreaterThanOrEqual(8)

      // The next set, in sight and ready to correct while resting.
      await expect(async () => {
        await aboveBar(screen, screen.getByRole('button', { name: 'Serie 2', exact: true }))
        await aboveBar(screen, screen.getByLabel('Kg, serie 2', { exact: true }))
      }).toPass()
      await screen.getByRole('button', { name: 'Sumar 2,5 kg, serie 2' }).click()
      await expect(screen.getByLabel('Kg, serie 2', { exact: true })).toHaveValue('40')
      await expect(screen.getByRole('timer', { name: /^Descanso/ })).toBeVisible()

      // After +15 s and after skipping, the next set stays in sight.
      await screen.getByRole('button', { name: '+15 s' }).click()
      await aboveBar(screen, screen.getByRole('button', { name: 'Serie 2', exact: true }))
      await screen.getByRole('button', { name: 'Saltar' }).click()
      await aboveBar(screen, screen.getByRole('button', { name: 'Serie 2', exact: true }))
    })
  }

  test('keeps the next set above the bar with five sets, after each tap', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 553 })
    const screen = await open(page, { ...gym, exercises: [{ ...press, sets: 5 }, plank] })
    for (const number of [1, 2, 3, 4]) {
      await screen.getByRole('button', { name: `Marcar serie ${number}` }).click()
      const next = screen.getByRole('button', { name: `Serie ${number + 1}`, exact: true })
      await expect(async () => aboveBar(screen, next)).toPass()
      await screen.getByRole('button', { name: '−15 s' }).click()
      await aboveBar(screen, next)
    }
  })

  for (const width of [375, 1280]) {
    test(`stays as wide as the window with long names, resting and rested (${width})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width === 375 ? 667 : 800 })
      const name49 = 'Remo con cuerda en polea para deltoides posterior'
      const routine = {
        ...gym,
        name: 'Fuerza de tren superior con gomas y mancuernas lar',
        exercises: [{ ...press, name: name49 }, plank],
      }
      const screen = await open(page, routine)
      const fits = async () => {
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
        expect(await screen.evaluate((one) => one.scrollWidth - one.clientWidth)).toBe(0)
      }
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      await fits()
      await wake(page, later(90 + 3600 - 60))
      await expect(screen.getByRole('alert')).toContainText('hace 59 min')
      await fits()
    })
  }
})

test.describe('a set that is a time', () => {
  test('counts itself from a tap, rings and ticks itself, then rests', async ({ page }) => {
    await recordDevice(page)
    const screen = await open(page, { ...gym, exercises: [plank, press] })
    await expect(screen.getByRole('img', { name: 'Serie 1: 0:30' })).toBeVisible()
    await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
    await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:30' })).toBeVisible()
    await wake(page, later(12))
    await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:18' })).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    await wake(page, later(31))
    await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // Its rest counts from the end of the set.
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:19' })).toBeVisible()
    expect((await device(page)).tones).toBeGreaterThan(0)
  })

  test('is as big as the rest, and can be ticked by hand or stopped', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    const screen = await open(page, { ...gym, exercises: [plank, press] })
    const start = screen.getByRole('button', { name: 'Empezar', exact: true })
    await expect(start).toBeInViewport({ ratio: 1 })
    expect((await start.boundingBox())?.height).toBeGreaterThanOrEqual(44)
    await start.click()
    const count = screen.getByRole('timer', { name: /^Serie 1/ })
    await expect(count).toBeInViewport({ ratio: 1 })
    const size = await count
      .getByText('0:30')
      .evaluate((one) => parseFloat(getComputedStyle(one).fontSize))
    expect(size).toBeGreaterThanOrEqual(40)

    await screen.getByRole('button', { name: 'Parar' }).click()
    await expect(screen.getByRole('timer')).toHaveCount(0)
    await expect(start).toBeVisible()

    // Ticked by hand without waiting: its rest starts.
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:20' })).toBeVisible()
  })

  test('is not offered for reps', async ({ page }) => {
    const screen = await open(page)
    await expect(screen.getByRole('heading', { name: 'Press banca' })).toBeVisible()
    await expect(screen.getByRole('button', { name: 'Empezar', exact: true })).toHaveCount(0)
  })
})

test.describe('the iPhone timer', () => {
  test('is not offered in a browser that is not an iPhone or an iPad', async ({ page }) => {
    await mockApi(page)
    await page.goto('/ajustes')
    await expect(page.getByRole('heading', { name: 'Tu perfil' })).toBeVisible()
    await expect(page.getByText('Temporizador del iPhone')).toHaveCount(0)
    await expect(page.getByLabel('Usar el temporizador del iPhone')).toHaveCount(0)
  })

  test('opens nothing elsewhere, even with the setting kept on', async ({ page }) => {
    await recordDevice(page)
    await page.addInitScript(
      `localStorage.setItem('enver:temporizador-iphone', '{"on":true,"name":"Descanso Enver"}')`,
    )
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await expect(screen.getByRole('timer')).toBeVisible()
    expect((await device(page)).opened).toEqual([])
  })

  test.describe('on an iPhone', () => {
    test.use({ userAgent: IPHONE })

    test('is off until turned on, and then opens nothing either', async ({ page }) => {
      await recordDevice(page)
      const screen = await open(page)
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      expect((await device(page)).opened).toEqual([])
    })

    test('guides in three steps, tries the shortcut and starts it on every rest', async ({
      page,
    }) => {
      await recordDevice(page)
      await mockApi(page, {
        'GET /api/routines': [gym],
        'GET /api/routines/1/progress': progress,
        'GET /api/exercises': catalog,
      })
      await page.goto('/ajustes')
      const use = page.getByLabel('Usar el temporizador del iPhone')
      await expect(use).not.toBeChecked()
      await expect(page.getByRole('list', { name: 'Cómo crear el atajo' })).toHaveCount(0)
      await use.check()
      const steps = page.getByRole('list', { name: 'Cómo crear el atajo' }).getByRole('listitem')
      await expect(steps).toHaveCount(3)
      await expect(steps.nth(0)).toContainText('Iniciar temporizador')
      await expect(steps.nth(2)).toContainText('Descanso Enver')
      // One sentence each.
      for (const step of await steps.all()) {
        expect((await step.innerText()).split('. ').length).toBe(1)
      }
      await page.getByLabel('Nombre del atajo').fill('Mi descanso')
      await expect(steps.nth(2)).toContainText('Mi descanso')
      await page.getByRole('button', { name: 'Probar' }).click()
      expect((await device(page)).opened).toEqual([
        'shortcuts://run-shortcut?name=Mi%20descanso&input=text&text=15',
      ])

      await page.goto('/deporte?entreno=1')
      const screen = page.getByRole('dialog', { name: 'Entreno: Fuerza A' })
      await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
      await expect(screen.getByRole('timer', { name: 'Descanso: quedan 1:30' })).toBeVisible()
      // Ticking a set by its row does the same.
      await screen.getByRole('button', { name: '+15 s' }).click()
      await screen.getByRole('button', { name: 'Serie 2', exact: true }).click()
      expect((await device(page)).opened).toEqual([
        'shortcuts://run-shortcut?name=Mi%20descanso&input=text&text=90',
        'shortcuts://run-shortcut?name=Mi%20descanso&input=text&text=90',
      ])

      // Turned off, nothing more.
      await page.goto('/ajustes')
      await page.getByLabel('Usar el temporizador del iPhone').uncheck()
      await page.goto('/deporte?entreno=1')
      await screen.getByRole('button', { name: 'Marcar serie 3' }).click()
      await expect(screen.getByRole('timer')).toBeVisible()
      expect((await device(page)).opened).toHaveLength(0)
    })
  })
})

test.describe('the ring, read at a glance', () => {
  /** Where the time's figures stand inside the ring's hole, in px. */
  async function figures(ring: Locator, time: string) {
    return ring.getByText(time, { exact: true }).evaluate((digits) => {
      const frame = digits.closest('[role="timer"], [role="img"]')!.getBoundingClientRect()
      const circle = digits.closest('[role="timer"], [role="img"]')!.querySelector('circle')!
      const scale = frame.width / 120
      const hole =
        (Number(circle.getAttribute('r')) - Number(circle.getAttribute('stroke-width')) / 2) * scale
      const box = digits.getBoundingClientRect()
      const cx = frame.x + frame.width / 2
      const cy = frame.y + frame.height / 2
      const corner = Math.max(
        ...[box.left, box.right].flatMap((x) =>
          [box.top, box.bottom].map((y) => Math.hypot(x - cx, y - cy)),
        ),
      )
      return { room: hole - corner, size: parseFloat(getComputedStyle(digits).fontSize) }
    })
  }

  for (const scheme of ['light', 'dark'] as const) {
    test(`leaves room between the figures and the ring (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme })
      await page.setViewportSize({ width: 375, height: 667 })
      for (const [seconds, time] of [
        [30, '0:30'],
        [90, '1:30'],
        [599, '9:59'],
        [600, '10:00'],
      ] as const) {
        const screen = await open(page, {
          ...gym,
          exercises: [{ ...press, rest_seconds: seconds }],
        })
        await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
        const ring = screen.getByRole('timer', { name: /^Descanso/ })
        const { room, size } = await figures(ring, time)
        expect(room, time).toBeGreaterThanOrEqual(8)
        if (seconds < 600) expect(size, time).toBeGreaterThanOrEqual(40)
        expect((await screen.locator('footer').boundingBox())?.height).toBeLessThanOrEqual(205)
        await page.evaluate('localStorage.clear()')
      }
    })
  }

  test('says the rest is over as a state, not as a button', async ({ page }) => {
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await wake(page, later(91))
    const over = screen.getByRole('alert')
    await expect(over).toHaveText('Descanso terminado')
    await expect(over.getByRole('button')).toHaveCount(0)
    const fill = (locator: Locator) =>
      locator.evaluate((one) => getComputedStyle(one).backgroundColor)
    expect(await fill(over)).not.toBe(
      await fill(screen.getByRole('button', { name: 'Marcar serie 2' })),
    )
  })

  test('leaves «Empezar» the only filled block beside a set by time', async ({ page }) => {
    const screen = await open(page, { ...gym, exercises: [plank, press] })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await wake(page, later(21))
    await expect(screen.getByRole('alert')).toBeVisible()
    const start = screen.getByRole('button', { name: 'Empezar', exact: true })
    const filled = await start.evaluate((button) => {
      const color = getComputedStyle(button).backgroundColor
      const block = button.closest('section')!
      return [...block.querySelectorAll('*')].filter(
        (one) => getComputedStyle(one).backgroundColor === color,
      ).length
    })
    expect(filled).toBe(1)
  })

  test('says how long ago by the clock when the page was hidden but kept running', async ({
    page,
  }) => {
    const screen = await open(page)
    const visibility = (state: string) =>
      page.evaluate(`
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${state}' })
        document.dispatchEvent(new Event('visibilitychange'))
      `)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await visibility('hidden')
    // The rest ends while hidden; the page's timers still run and see it on time.
    await page.clock.setFixedTime(later(91))
    const over = screen.getByRole('alert')
    await expect(over).toBeAttached()
    await page.clock.setFixedTime(later(90 + 125))
    await visibility('visible')
    await expect(over).toHaveText('Descanso terminado hace 2 min')
    // And it keeps counting while it shows, with nothing else happening.
    await page.clock.setFixedTime(later(90 + 190))
    await expect(over).toHaveText('Descanso terminado hace 3 min', { timeout: 10_000 })
  })
})
