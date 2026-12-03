// The service worker: it keeps the app itself (the page, its scripts, styles and fonts) on the
// device, so that the installed app opens without a connection. It keeps no data: what a person
// last saw is the app's business, not this file's.
//
// The rules it keeps (docs/design.md, "Rules the code keeps"):
//
// - It never answers or stores a request to /api, one that is not a GET, or one for another
//   origin: those go to the network as if this file did not exist.
// - Opening the app asks the network first and falls back to the stored page only when the
//   network does not answer, so a new deploy always reaches a phone that is online, whatever
//   version of this file the phone has.
// - Whatever goes wrong in here ends in the network, never in a blank page.
// - The exercise catalog's pictures (/exercises/…) are static files of the app too, but there are
//   too many to store them all: each one is kept the first time it is asked for, up to a limit,
//   so the pictures of a person's routines (asked ahead by src/offline/warmup.ts) are there
//   without a connection. A picture never changes under the same name (docs/exercise-catalog.md),
//   so the one kept is always right, and it outlives a new version of the app.
//
// It is built apart from the app (vite.config.ts, `serviceWorker`): this file is written to
// /sw.js with the placeholders below filled in, and it must stay one self-contained script,
// with no imports. Only production builds register it (src/offline/register.ts).
//
// To retire it from the phones that have it, deploy a /sw.js that unregisters itself
// (`self.registration.unregister()` in its `activate`): a browser fetches /sw.js from the
// network without asking this worker.
declare const self: ServiceWorkerGlobalScope

/** Changes whenever a file of the build does: each version has its own cache. */
const VERSION = '__ENVER_SW_VERSION__'
/** What to keep: the build's files, as paths. */
const FILES: readonly string[] = JSON.parse('__ENVER_SW_FILES__')
/** The files the page itself names: a page that does not name them belongs to another build. */
const ENTRIES: readonly string[] = JSON.parse('__ENVER_SW_ENTRIES__')

const PREFIX = 'enver-app-'
const CACHE = PREFIX + VERSION
/** The page is stored once, under this path, and answers every address of the app. */
const SHELL = '/'
/** How long opening the app waits for the network before showing the stored page. */
const PATIENCE_MS = 3000

const kept = new Set(FILES)

/** Where the catalog's pictures are kept: not a version's cache, so a deploy leaves them. */
const PICTURES = 'enver-pictures'
/** How many pictures are kept at most: two for each exercise of a few routines, and more. */
const PICTURES_KEPT = 300

function isHtml(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').includes('text/html')
}

/** A copy that forgets it was redirected: a browser refuses a redirected answer to a navigation. */
async function settled(response: Response): Promise<Response> {
  if (!response.redirected) return response
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  })
}

/**
 * Stores the whole build or nothing. A deploy may land between fetching this file and fetching
 * the rest, and the host answers a file that no longer exists with the page itself (200, HTML):
 * anything that is not what it should be fails the install, and the browser tries again later.
 */
async function install(): Promise<void> {
  const cache = await caches.open(CACHE)
  const page = await fetch(SHELL, { cache: 'no-store' })
  if (!page.ok || !isHtml(page)) throw new Error(`The page answered ${page.status}.`)
  const html = await page.clone().text()
  if (!ENTRIES.every((entry) => html.includes(entry))) {
    throw new Error('The page belongs to another build.')
  }
  await cache.put(SHELL, await settled(page))
  await Promise.all(
    FILES.map(async (file) => {
      // A file under /assets/ carries a hash of its content in its name: the one an earlier
      // version stored is the same file. Anything else is asked for again.
      const earlier = file.startsWith('/assets/') ? await caches.match(file) : undefined
      const response = earlier ?? (await fetch(file, { cache: 'no-cache' }))
      if (!response.ok || isHtml(response)) throw new Error(`${file} is not in this build.`)
      await cache.put(file, await settled(response))
    }),
  )
}

async function activate(): Promise<void> {
  const names = await caches.keys()
  await Promise.all(
    names
      .filter((name) => name.startsWith(PREFIX) && name !== CACHE)
      .map((name) => caches.delete(name)),
  )
  await self.clients.claim()
}

/** The network's answer, or the stored page when the network fails or takes too long. */
async function open(request: Request): Promise<Response> {
  const stored = await caches.match(SHELL, { cacheName: CACHE }).catch(() => undefined)
  if (!stored) return fetch(request)
  const late = new Promise<Response>((resolve) => setTimeout(() => resolve(stored), PATIENCE_MS))
  return Promise.race([fetch(request).catch(() => stored), late])
}

/** A file of the build: the stored one, or the network if it is not there after all. */
async function file(request: Request, path: string): Promise<Response> {
  const stored = await caches.match(path, { cacheName: CACHE }).catch(() => undefined)
  return stored ?? fetch(request)
}

function isPicture(path: string): boolean {
  return path.startsWith('/exercises/') && path.endsWith('.webp')
}

/** Forgets the pictures kept first, beyond the limit. */
async function trim(cache: Cache): Promise<void> {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, -PICTURES_KEPT).map((key) => cache.delete(key)))
}

/** A picture of the catalog: the one kept, or the network's, kept for the next time. */
async function picture(request: Request, path: string): Promise<Response> {
  const cache = await caches.open(PICTURES).catch(() => undefined)
  const stored = await cache?.match(path).catch(() => undefined)
  if (stored) return stored
  const response = await fetch(request)
  // Only a picture: the host answers a missing file with the page itself.
  const type = response.headers.get('content-type') ?? ''
  if (cache && response.ok && type.startsWith('image/')) {
    await cache
      .put(path, response.clone())
      .then(() => trim(cache))
      .catch(() => undefined)
  }
  return response
}

self.addEventListener('install', (event) => {
  // Take over as soon as everything is stored: an installed app is rarely closed, so a worker
  // that waited for it would wait for days.
  event.waitUntil(install().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(activate())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return
  if (request.mode === 'navigate') event.respondWith(open(request))
  else if (kept.has(url.pathname)) event.respondWith(file(request, url.pathname))
  else if (isPicture(url.pathname)) {
    event.respondWith(picture(request, url.pathname).catch(() => fetch(request)))
  }
})
