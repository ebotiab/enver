// A picture of the screen a test is on, for comparing two versions of the visor by eye.
//
//   test('draws the day as a line', { tag: '@shot' }, async ({ page }) => {
//     …
//     await shot(page, 'today')
//   })
//
// On every pull request the Screenshots job (.github/workflows/shots.yml) runs the tests tagged
// `@shot`, on main and on main with the pull request merged, and the owner is shown the screens
// that came out different before the change is merged. A test that takes a picture carries the
// tag, or `shot` fails it: the job would never run it, and its screen would change unseen.
//
// Otherwise it does nothing unless SHOTS=1, so the tests run as before. With it, each call writes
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

/** What a test that takes a picture is tagged with; the Screenshots job runs only these. */
const TAG = '@shot'

/** No animation, no transition, no blinking caret: nothing is caught halfway. */
const STILL = `
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
    caret-color: transparent !important;
  }
`

export async function shot(page: Page, name: string) {
  const info = test.info()
  // Checked on every run, not only when pictures are taken: the ordinary browser tests are
  // what tells whoever wrote the test that its picture would never be taken.
  if (!info.tags.includes(TAG)) {
    throw new Error(
      `shot('${name}'): tag this test with { tag: '${TAG}' }. The Screenshots job runs only the tests with that tag, so this picture would never be taken.`,
    )
  }
  if (process.env.SHOTS !== '1') return
  // The picture goes to <view>/<name>.png, and the job that compares pictures looks nowhere else:
  // one that landed deeper, or beside the views, would pass as "unchanged" without being looked at.
  const view = info.project.name
  if (!view || /[\\/]/.test(view) || /[\\/]/.test(name)) {
    throw new Error(
      `shot('${name}'): the picture's name and the Playwright project's name ('${view}') must not be empty or contain a slash.`,
    )
  }
  await page.evaluate(async () => {
    await document.fonts.ready
    // Every picture drawn, not only asked for (a broken one stays broken: that is the screen).
    await Promise.all(Array.from(document.images, (image) => image.decode().catch(() => {})))
  })
  await page.screenshot({
    path: `${DIR}/${view}/${name}.png`,
    fullPage: true,
    animations: 'disabled',
    caret: 'hide',
    style: STILL,
  })
}
