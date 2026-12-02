// What the app keeps on the device, in IndexedDB: a handful of values by name.
//
// It is a convenience, never the truth: every call gives up after a moment and none throws, so
// a browser that refuses storage (private browsing, a full disk) leaves an app that works with a
// connection and simply keeps nothing. A call that fails closes the database, so that the next
// one opens it again: a phone may drop the connection of an app left in the background.

const DATABASE = 'enver'
const STORE = 'device'
/** How long one call waits for the browser. */
const PATIENCE_MS = 2000

let opening: Promise<IDBDatabase> | undefined

function database(): Promise<IDBDatabase> {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => {
      // The browser closed it under the app: open it again next time.
      request.result.onclose = () => {
        opening = undefined
      }
      resolve(request.result)
    }
    request.onerror = () => reject(request.error ?? new Error('IndexedDB did not open.'))
    request.onblocked = () => reject(new Error('IndexedDB is blocked.'))
  })
  return opening
}

type Outcome<T> = { ok: true; value: T } | { ok: false }

/** Runs one request in its own transaction, and says whether it was done. */
async function run<T>(
  mode: IDBTransactionMode,
  ask: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<Outcome<T>> {
  const failed: Outcome<T> = { ok: false }
  const answer = database().then(
    (db) =>
      new Promise<Outcome<T>>((resolve) => {
        const transaction = db.transaction(STORE, mode)
        const request = ask(transaction.objectStore(STORE))
        transaction.oncomplete = () => resolve({ ok: true, value: request.result })
        transaction.onerror = () => resolve(failed)
        transaction.onabort = () => resolve(failed)
      }),
  )
  const late = new Promise<Outcome<T>>((resolve) => setTimeout(() => resolve(failed), PATIENCE_MS))
  const outcome = await Promise.race([answer, late]).catch(() => failed)
  if (!outcome.ok) opening = undefined
  return outcome
}

export async function read<T>(name: string): Promise<T | undefined> {
  const outcome = await run<T>('readonly', (store) => store.get(name) as IDBRequest<T>)
  return outcome.ok ? outcome.value : undefined
}

export async function write(name: string, value: unknown): Promise<void> {
  await run('readwrite', (store) => store.put(value, name))
}

export async function remove(name: string): Promise<void> {
  await run('readwrite', (store) => store.delete(name))
}

/** Forgets everything; says whether it did. It tries twice: the second opens the database again. */
export async function clear(): Promise<boolean> {
  const erase = () => run('readwrite', (store) => store.clear())
  return (await erase()).ok || (await erase()).ok
}
