// How long the visor waits for the API before it counts a request as unanswered.
//
// A phone that comes back from the background can keep a connection that never answers: without
// a limit, a screen waits for it forever ("Cargando…" with nothing to tap). Past the limit the
// request fails as if there were no connection, so the query library retries it and then the
// screen says so (`LoadError` with «Reintentar», or what it had and the offline notice), and a
// save ends with "Sin conexión: no se ha guardado."

/** What any request waits: far more than a healthy answer takes, far less than a person waits. */
export const PATIENCE_MS = 15_000

/** What a request that does real work waits: a model, a file to read, a whole account. */
export const LONG_PATIENCE_MS = 120_000

/** The paths whose work takes long by nature: the assistant (and its microphone), imports,
 * exports and restoring a backup. */
const LONG = [/^\/api\/assistant(\/|$)/, /\/import(\/|$)/, /^\/api\/export$/, /\/restore$/]

/** Saves that keep a limit of their own, and say in their own words that it ran out: a guided
 * workout's (`SAVE_SECONDS` in features/training/GuidedFinish.tsx). */
const OWN_LIMIT = [/^\/api\/workouts(\/|$)/]

/** How long a request to this path may wait for an answer. */
export function patienceFor(method: string, path: string): number {
  if (LONG.some((pattern) => pattern.test(path))) return LONG_PATIENCE_MS
  if (method !== 'GET' && OWN_LIMIT.some((pattern) => pattern.test(path))) return LONG_PATIENCE_MS
  return PATIENCE_MS
}

/**
 * `fetch`, but a request with no answer in its time fails the way one without a connection does
 * (a `TypeError`), so everything downstream (`unanswered`, the offline notice) treats it so.
 * Cancelling the request itself (leaving a screen) still cancels it as before.
 */
export function patientFetch(request: Request): Promise<Response> {
  const limit = new AbortController()
  const own = request.signal
  const cancel = () => limit.abort(own.reason)
  if (own.aborted) cancel()
  else own.addEventListener('abort', cancel, { once: true })
  let late = false
  const timer = setTimeout(
    () => {
      late = true
      limit.abort()
    },
    patienceFor(request.method, new URL(request.url).pathname),
  )
  return fetch(new Request(request, { signal: limit.signal }))
    .catch((error: unknown) => {
      if (late) throw new TypeError('The API did not answer in time.')
      throw error
    })
    .finally(() => {
      clearTimeout(timer)
      own.removeEventListener('abort', cancel)
    })
}
