// The copy of a person's data on their device: what the app last showed them, so that it opens
// without a connection. copy.ts has the rules; this file reads and writes the copy (store.ts)
// and moves it to and from the query cache.
//
// Everything here belongs to one account. `forget` erases it all, and the sign-in gate
// (RequireSignIn.tsx) calls it when the person signs out, when the server says the session is
// over, and when another account signs in.
import type { QueryClient } from '@tanstack/react-query'

import type { User } from '../api/client'
import { toKeep, trusted, usable, type Copy, type Entry, type Session } from './copy'
import { clear, read, remove, write } from './store'

/** A hash of the API's types (vite.config.ts): a copy made with another API is not used. */
const SCHEMA = String(import.meta.env.VITE_SCHEMA ?? '')
const SESSION = 'session'
const COPY = 'copy'
/** Changes are written together, a moment after the last one. */
const DELAY_MS = 1000

// Erasing the device's storage can fail (a phone may have closed it), and nothing kept for
// someone who signed out may ever be used again. So forgetting first leaves this mark, which is
// written at once and cannot fail halfway; while it is there nothing kept is read, and it is
// only removed once the storage was really erased.
const FORGOTTEN = 'enver:forgotten'

function marked(): boolean {
  try {
    return localStorage.getItem(FORGOTTEN) !== null
  } catch {
    return false
  }
}

function mark(on: boolean): void {
  try {
    if (on) localStorage.setItem(FORGOTTEN, '1')
    else localStorage.removeItem(FORGOTTEN)
  } catch {
    // No storage at all: nothing was kept either.
  }
}

/**
 * The service worker's cache of the catalog's pictures (`PICTURES` in src/sw.ts, which imports
 * nothing): the pictures are everyone's, but which ones are kept tells a person's routines.
 */
const PICTURES = 'enver-pictures'

/** Erases everything the device keeps about whoever was signed in. */
export async function forget(): Promise<void> {
  mark(true)
  await globalThis.caches?.delete(PICTURES).catch(() => false)
  if (await clear()) mark(false)
}

/** Whether what the device keeps may be read: finishes an erase that did not get done. */
async function readable(): Promise<boolean> {
  if (marked()) await forget()
  return !marked()
}

/** Who the app may open as without asking the server first, if anyone. */
export async function remembered(): Promise<User | null> {
  if (!(await readable())) return null
  const session = await read<Session>(SESSION)
  return trusted(session, Date.now()) ? session.user : null
}

/** Shows this person their copy: fills the query cache where it has nothing yet. */
export async function restore(queryClient: QueryClient, user: User): Promise<void> {
  if (!(await readable())) return
  const copy = await read<Copy>(COPY)
  for (const { key, data, updatedAt } of usable(copy, user, SCHEMA, Date.now())) {
    if (queryClient.getQueryData(key) !== undefined) continue
    queryClient.setQueryData(key, data, { updatedAt })
    // Shown at once, and asked again as soon as a screen uses it: it is what was last seen, not
    // what there is.
    void queryClient.invalidateQueries({ queryKey: key, exact: true, refetchType: 'none' })
  }
}

/**
 * The server says who is signed in: from now the device is theirs. Anything kept for another
 * account is erased before they see a screen.
 */
export async function welcome(queryClient: QueryClient, user: User): Promise<void> {
  const session = (await readable()) ? await read<Session>(SESSION) : undefined
  if (session && session.user.id !== user.id) {
    queryClient.clear()
    await forget()
  } else {
    await restore(queryClient, user)
  }
  await write(SESSION, { user, checkedAt: Date.now() } satisfies Session)
  // Ask the browser not to evict this origin's storage when the device runs short.
  void navigator.storage?.persist?.().catch(() => {})
}

/** Keeps this person's copy up to date while the app is open. Returns how to stop. */
export function keep(queryClient: QueryClient, user: User): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined

  async function save() {
    clearTimeout(timer)
    timer = undefined
    // Another window may have signed this person out, or someone else in: the device is no
    // longer theirs to write to.
    const session = (await readable()) ? await read<Session>(SESSION) : undefined
    if (session?.user.id !== user.id) return
    const entries: Entry[] = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => ({
        key: query.queryKey,
        data: query.state.data,
        updatedAt: query.state.dataUpdatedAt,
      }))
    const copy: Copy = { userId: user.id, schema: SCHEMA, entries: toKeep(entries, Date.now()) }
    await write(COPY, copy)
  }
  // A phone closes an app in the background without telling it: write before going there.
  function leaving() {
    if (document.visibilityState === 'hidden' && timer !== undefined) void save()
  }

  const unsubscribe = queryClient.getQueryCache().subscribe(() => {
    timer ??= setTimeout(() => void save(), DELAY_MS)
  })
  document.addEventListener('visibilitychange', leaving)
  return () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', leaving)
    // What was waiting is written now, not dropped: stopping is not forgetting.
    if (timer !== undefined) void save()
  }
}

/**
 * Erases the data kept, not who was signed in: for a copy the app can no longer read
 * (app/ErrorBoundary.tsx). The person stays signed in and the screens ask for everything again.
 */
export async function discard(queryClient: QueryClient): Promise<void> {
  queryClient.clear()
  await remove(COPY)
}
