// Registers the service worker (src/sw.ts), which keeps the app on the device so that it opens
// without a connection, and moves an open page to a new version when one arrives (./update.ts).
// Only in production builds: in development Vite serves the modules one by one and there is no
// /sw.js.
import { shouldReload } from './update'

const RELOADED_FROM = 'enver-reloaded-from'

/** The running build: the address of this script carries a hash of its content. */
const BUILD = import.meta.url

/** A form is open (a sheet is a <dialog>), or a field of a form has something written in it. */
function busy(): boolean {
  if (document.querySelector('dialog[open]')) return true
  return [...document.querySelectorAll('form input, form textarea')].some(
    (field) =>
      (field instanceof HTMLTextAreaElement ||
        (field instanceof HTMLInputElement &&
          !['checkbox', 'radio', 'hidden', 'search'].includes(field.type))) &&
      field.value !== '',
  )
}

/** Reloads the page at the next moment when nothing is lost, once a new worker has taken over. */
function followNewVersions(container: ServiceWorkerContainer): void {
  // The first worker taking over a page is not a new version: that page is already the latest.
  let replaced = false
  let controlled = container.controller !== null
  container.addEventListener('controllerchange', () => {
    if (controlled) replaced = true
    controlled = true
  })
  document.addEventListener('visibilitychange', () => {
    const reloadedFrom = sessionStorage.getItem(RELOADED_FROM)
    const moment = { replaced, busy: busy(), online: navigator.onLine, build: BUILD, reloadedFrom }
    if (!shouldReload(moment)) return
    sessionStorage.setItem(RELOADED_FROM, BUILD)
    window.location.reload()
  })
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  followNewVersions(navigator.serviceWorker)
  // After the page has loaded: storing the app must not compete with showing it.
  window.addEventListener('load', () => {
    navigator.serviceWorker
      // The browser asks the network for /sw.js itself, never its HTTP cache.
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        // A browser looks for a new worker when a page is opened. An installed app is rarely
        // opened: it comes back from the background, so look then too.
        document.addEventListener('visibilitychange', () => {
          // Without a connection there is nothing to look for.
          if (document.visibilityState === 'visible') registration.update().catch(() => {})
        })
      })
      // Reported like any other error of the page (src/telemetry.ts); the app works without it.
      .catch((error: unknown) => reportError(error))
  })
}
