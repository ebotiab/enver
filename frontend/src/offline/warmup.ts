// Asks ahead for what a person needs most when the connection goes: the day, the tasks, the
// week's menu and shopping list, and the pictures of the exercises of their routines. With them in
// the cache (and so in the copy kept on the device), the shopping list is there in the
// supermarket even if its tab was not opened at home, and a guided workout shows its pictures in
// a gym without coverage.
//
// Each query is asked exactly as its screen asks it, so they share one entry of the cache: when
// a screen changes what it asks, change it here too (e2e/offline-data.spec.ts checks the list).
import { $api, queryClient } from '../api/client'
import { linkedExercise, motionPictures } from '../features/training/catalog'
import { addDays, mondayOf, today } from '../lib/dates'

export function warmUp(): void {
  const date = today()
  const monday = mondayOf(date)
  // What is fresh is not asked again, and a failure is the screen's to show, not this one's.
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/today', { params: { query: { date } } }),
  )
  // Tomorrow's too: opened without a connection the next morning, Hoy has something to show.
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/today', { params: { query: { date: addDays(date, 1) } } }),
  )
  void queryClient.prefetchQuery($api.queryOptions('get', '/api/profile'))
  void queryClient.prefetchQuery($api.queryOptions('get', '/api/tasks'))
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/meals', {
      params: { query: { start: monday, end: addDays(monday, 6) } },
    }),
  )
  void queryClient.prefetchQuery($api.queryOptions('get', '/api/recipes'))
  void queryClient.prefetchQuery(
    $api.queryOptions('get', '/api/shopping/{week}', { params: { path: { week: monday } } }),
  )
  void warmPictures().catch(() => undefined)
}

/** As `useCatalog` asks for it: the catalog changes only with a deploy. */
const CATALOG_FRESH_MS = 24 * 60 * 60 * 1000

/** How long the pictures wait for the service worker to take over the page. */
const WORKER_PATIENCE_MS = 10_000

/**
 * Resolves once the service worker answers this page's requests (on the first visit it takes
 * over a moment after the page opens), or after a while without one (development, a browser
 * without workers): the browser's own cache keeps the pictures then.
 */
function controlled(): Promise<void> {
  const workers = navigator.serviceWorker
  if (!workers || workers.controller) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      window.clearTimeout(timer)
      workers.removeEventListener('controllerchange', done)
      resolve()
    }
    const timer = window.setTimeout(done, WORKER_PATIENCE_MS)
    workers.addEventListener('controllerchange', done)
  })
}

/**
 * Asks for the pictures of every exercise of the person's routines, so that the service worker
 * keeps them (src/sw.ts) and the browser has them in its own cache. Only those: the catalog has
 * hundreds.
 */
async function warmPictures(): Promise<void> {
  const [routines, catalog] = await Promise.all([
    queryClient.fetchQuery($api.queryOptions('get', '/api/routines')),
    queryClient.fetchQuery({
      ...$api.queryOptions('get', '/api/exercises'),
      staleTime: CATALOG_FRESH_MS,
    }),
  ])
  await controlled()
  const pictures = new Set<string>()
  for (const routine of routines) {
    for (const exercise of routine.exercises ?? []) {
      const linked = linkedExercise(catalog, exercise.catalog_id)
      if (linked) for (const src of motionPictures(linked)) pictures.add(src)
    }
  }
  // One after another: a phone on a gym's network should not start dozens at once.
  for (const src of pictures) {
    // Read to the end, so that the browser's own cache has the whole picture too.
    const read = await fetch(src)
      .then((answer) => answer.blob())
      .catch(() => null)
    if (read === null) return
  }
}
