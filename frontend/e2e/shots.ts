// A picture of the screen a test is on, for comparing two versions of the visor by eye.
//
//   await shot(page, 'today')
//
// It does nothing unless SHOTS=1, so the tests run as before. With it, each call writes
// `shots/<project>/<name>.png` (SHOTS_DIR chooses another folder than `shots`). The same code
// must give the same file every time, so the picture is taken with everything that moves held
// still. What already holds the rest still: `mockApi` fixes the clock and answers /api
// (e2e/api.ts), and playwright.config.ts fixes the viewport of each project, the locale, the
// time zone and how the browser draws (SHOTS_ARGS).
//
// The clock is fixed, but timers still run by real time: a screen that changes by itself (the
// guided workout's two pictures) is taken from a test that asks for reduced motion.
/// <reference lib="dom" />
import { test, type Page } from '@playwright/test'

const DIR = process.env.SHOTS_DIR ?? 'shots'

/** No animation, no transition, no blinking caret: nothing is caught halfway. */
const STILL = `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    caret-color: transparent !important;
  }
`

export async function shot(page: Page, name: string) {
  if (process.env.SHOTS !== '1') return
  await page.evaluate(async () => {
    await document.fonts.ready
    // Every picture drawn, not only asked for (a broken one stays broken: that is the screen).
    await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => {})))
  })
  await page.screenshot({
    path: `${DIR}/${test.info().project.name}/${name}.png`,
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    style: STILL,
  })
}
