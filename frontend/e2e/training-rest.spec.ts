import { expect, test, type Locator } from '@playwright/test'

import { aboveBar, device, gym, later, open, plank, press, recordDevice, wake } from './guided.ts'

// The rest between sets of the guided workout as a ring that can be moved, its end, and the sets
// that are a time (the iPhone's own timer: training-phone.spec.ts). The clock is the test's
// (mockApi fixes it at NOW): `wake` moves it as a phone that slept would.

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
