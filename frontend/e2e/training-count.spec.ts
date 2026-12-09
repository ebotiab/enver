import { expect, test, type Locator, type Page } from '@playwright/test'

import { device, gym, later, open, plank, press, recordDevice, wake } from './guided.ts'

// A set that is a time counting survives a reload, the phone dropping the page and «Salir» and
// «Seguir», with what was left of it; one whose time went by meanwhile waits to be ticked, without
// ringing late (#154). And the word that a rest is over stops after an hour.

const timedFirst = { ...gym, exercises: [plank, press] }
const workout = (page: Page) => page.getByRole('dialog', { name: 'Entreno: Fuerza A' })

/** The set by time started at NOW and the clock moved `seconds` on. */
async function started(page: Page, seconds: number) {
  await recordDevice(page)
  const screen = await open(page, timedFirst)
  await screen.getByRole('button', { name: 'Empezar', exact: true }).click()
  await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:30' })).toBeVisible()
  await wake(page, later(seconds))
  return screen
}

/** Nothing rang or vibrated, and the first set waits to be ticked, with nothing counting. */
async function waitsQuietly(page: Page, screen: Locator) {
  await expect(screen.getByRole('button', { name: 'Marcar serie 1' })).toBeVisible()
  await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(screen.getByRole('img', { name: 'Serie 1: 0:30' })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(screen.getByRole('timer')).toHaveCount(0)
  await expect(screen.getByRole('alert')).toHaveCount(0)
  expect((await device(page)).tones).toBe(0)
  expect((await device(page)).vibrations).toEqual([])
}

async function leaveAndComeBack(page: Page, screen: Locator) {
  await screen.getByRole('button', { name: 'Salir' }).click()
  await expect(screen).toBeHidden()
  await page.getByRole('tab', { name: 'Rutinas' }).click()
  await page.getByText('Fuerza A').click()
  await page.getByRole('button', { name: 'Seguir' }).click()
  return workout(page)
}

test.describe('a set by time counting', () => {
  test('goes on counting what was left of it after a reload, then ticks itself', async ({
    page,
  }) => {
    let screen = await started(page, 12)
    await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:18' })).toBeVisible()
    await page.reload()
    screen = workout(page)
    await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:18' })).toBeVisible()
    await wake(page, later(20))
    await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:10' })).toBeVisible()
    await wake(page, later(30.5))
    await expect(screen.getByRole('button', { name: 'Serie 1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // Its rest counts from the end of the set.
    await expect(screen.getByRole('timer', { name: 'Descanso: quedan 0:20' })).toBeVisible()
  })

  test('waits to be ticked, silent, when a reload comes after its time', async ({ page }) => {
    await started(page, 5)
    await page.clock.setFixedTime(later(45))
    await page.reload()
    await waitsQuietly(page, workout(page))
  })

  test('goes on counting after «Salir» and «Seguir»', async ({ page }) => {
    let screen = await started(page, 10)
    screen = await leaveAndComeBack(page, screen)
    await expect(screen.getByRole('timer', { name: 'Serie 1: quedan 0:20' })).toBeVisible()
  })

  test('waits to be ticked, silent, after «Salir» and «Seguir» past its time', async ({ page }) => {
    let screen = await started(page, 10)
    await screen.getByRole('button', { name: 'Salir' }).click()
    await expect(screen).toBeHidden()
    await page.clock.setFixedTime(later(300))
    await page.getByRole('tab', { name: 'Rutinas' }).click()
    await page.getByText('Fuerza A').click()
    await page.getByRole('button', { name: 'Seguir' }).click()
    screen = workout(page)
    await waitsQuietly(page, screen)
  })

  test('stopped, stays stopped after a reload', async ({ page }) => {
    let screen = await started(page, 10)
    await screen.getByRole('button', { name: 'Parar' }).click()
    await page.reload()
    screen = workout(page)
    await expect(screen.getByRole('img', { name: 'Serie 1: 0:30' })).toBeVisible()
    await expect(screen.getByRole('timer')).toHaveCount(0)
  })
})

test.describe('the word that a rest is over', () => {
  test('says how long ago up to an hour, then is gone', async ({ page }) => {
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    // Out of sight when it ended (90 s after the tick): back almost an hour later.
    await wake(page, later(90 + 3599))
    const over = screen.getByRole('alert')
    await expect(over).toHaveText('Descanso terminado hace 59 min')
    // On one line under the words, at 375 px wide: "hace 59 min" is the longest it gets.
    const line = over.getByText('hace 59 min')
    expect((await line.boundingBox())!.height).toBeLessThan(30)
    await wake(page, later(90 + 3600))
    await expect(screen.getByRole('alert')).toHaveCount(0)
    await expect(screen.getByText(/hace \d+ h/)).toHaveCount(0)
    await expect(screen.getByRole('button', { name: 'Marcar serie 2' })).toBeVisible()
  })

  test('seen at once, is gone an hour later on a screen left open', async ({ page }) => {
    const screen = await open(page)
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    for (let step = 0; step < 6; step++) await screen.getByRole('button', { name: '−15 s' }).click()
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado')
    await wake(page, later(3599))
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado')
    await wake(page, later(3600))
    await expect(screen.getByRole('alert')).toHaveCount(0)
  })

  test('beside a set by time, is gone after the hour too', async ({ page }) => {
    const screen = await open(page, { ...gym, exercises: [{ ...plank, sets: 3 }, press] })
    await screen.getByRole('button', { name: 'Marcar serie 1' }).click()
    await wake(page, later(20 + 3599))
    await expect(screen.getByRole('alert')).toHaveText('Descanso terminado hace 59 min')
    await wake(page, later(20 + 3600))
    await expect(screen.getByRole('alert')).toHaveCount(0)
    await expect(screen.getByRole('button', { name: 'Empezar', exact: true })).toBeVisible()
  })
})
