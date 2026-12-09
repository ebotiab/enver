import { once } from 'node:events'
import { createServer, type AddressInfo } from 'node:net'

import { defineConfig, devices } from '@playwright/test'

// End-to-end tests of the visor. They start Vite and answer /api themselves (page.route), so they
// need neither the API nor the database.
//
// Most run against the development server. What only exists in a build (the service worker that
// opens the app without a connection: e2e/offline.spec.ts) runs in the project `installed`,
// against the build served by `vite preview`.

// A port nothing listens on: the system gives one to a server on port 0, closed right away.
// Two at once, each still open while the other is found, so they cannot be the same.
async function freePorts(): Promise<[number, number]> {
  const servers = [createServer().listen(0, '127.0.0.1'), createServer().listen(0, '127.0.0.1')]
  await Promise.all(servers.map((server) => once(server, 'listening')))
  const [first, second] = servers.map((server) => (server.address() as AddressInfo).port)
  for (const server of servers) server.close()
  await Promise.all(servers.map((server) => once(server, 'close')))
  return [first!, second!]
}

// Vite runs on free ports, so several projects or worktrees can run their checks at once.
// E2E_PORT and E2E_BUILD_PORT choose them instead. Each worker loads this file again with the
// environment of the main process, so writing the ports there keeps them all on the same servers.
if (!process.env.E2E_PORT || !process.env.E2E_BUILD_PORT) {
  const [dev, build] = await freePorts()
  process.env.E2E_PORT ??= String(dev)
  process.env.E2E_BUILD_PORT ??= String(build)
}
const port = Number(process.env.E2E_PORT)
const baseURL = `http://127.0.0.1:${port}`
const buildPort = Number(process.env.E2E_BUILD_PORT)
const buildURL = `http://127.0.0.1:${buildPort}`
// For the pictures of SHOTS=1 (e2e/shots.ts), which must come out the same every time. The
// browser draws a page in tiles, and redraws only the part of a tile that changed: the smoothed
// edge of a shape cut by either border comes out a shade different, and where the borders fall
// depends on when each answer of the API arrived. So: the whole tile again, and one tile a layer.
const SHOTS_ARGS =
  process.env.SHOTS === '1'
    ? [
        '--disable-partial-raster',
        '--default-tile-width=8192',
        '--default-tile-height=8192',
        '--max-untiled-layer-width=8192',
        '--max-untiled-layer-height=8192',
      ]
    : []
/** The tests of the built app, with its service worker. */
const INSTALLED = /offline\.spec\.ts$/

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  fullyParallel: true,
  // Locally two workers: several projects or agents often test on the same machine at once.
  workers: process.env.CI ? undefined : Number(process.env.E2E_WORKERS ?? 2),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // The visor is in Spanish and shows local dates: the tests run where its first user lives.
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    // Where Playwright cannot download its own browser (a cloud coding session),
    // ENVER_CHROME_PATH names a Chrome that is already installed (scripts/cloud-setup.sh).
    launchOptions: {
      ...(process.env.ENVER_CHROME_PATH ? { executablePath: process.env.ENVER_CHROME_PATH } : {}),
      // A microphone that needs neither a device nor a person to allow it: the browser records
      // a made-up tone (e2e/assistant.spec.ts records with the browser's own recorder once).
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...SHOTS_ARGS],
    },
  },
  webServer: [
    {
      command: `npm run dev -- --port ${port} --strictPort --host 127.0.0.1`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite build && npx vite preview --port ${buildPort} --strictPort --host 127.0.0.1`,
      url: buildURL,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'desktop', testIgnore: INSTALLED, use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testIgnore: INSTALLED, use: { ...devices['Pixel 7'] } },
    // On a phone, where the app is installed.
    { name: 'installed', testMatch: INSTALLED, use: { ...devices['Pixel 7'], baseURL: buildURL } },
  ],
})
