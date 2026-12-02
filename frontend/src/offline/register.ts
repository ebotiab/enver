// Registers the service worker (src/sw.ts), which keeps the app on the device so that it opens
// without a connection. Only in production builds: in development Vite serves the modules one by
// one and there is no /sw.js.

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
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
