// The rules of the copy of a person's data that the app keeps on their device, so that it opens
// without a connection showing what they last saw. Plain logic; device.ts reads and writes it.
//
// The rules (docs/design.md, "Rules the code keeps"):
//
// - The copy belongs to one account and one shape of the API: for another account, or after the
//   API changed, it is not used.
// - It is used without asking the server only while the server confirmed the session less than
//   a week ago, which is how long an idle session lasts.
// - What only the settings read (context notes, backups, the suggested serving and the body
//   data behind it) is never kept.
import type { User } from '../api/client'

/** One query's data as last seen: the key the app asks it by, the data and when it arrived. */
export type Entry = { key: readonly unknown[]; data: unknown; updatedAt: number }

/** Who was signed in on this device and when the server last said so. */
export type Session = { user: User; checkedAt: number }

/** The data kept, with whose it is and the shape of the API it came from. */
export type Copy = { userId: number; schema: string; entries: Entry[] }

const DAY_MS = 24 * 60 * 60 * 1000
/** An idle session ends after a week (backend: `sessions.IDLE_TIMEOUT`). */
export const SESSION_MS = 7 * DAY_MS
/** Data nobody has seen refreshed for a month is dropped: every week ever opened would stay. */
export const ENTRY_MS = 30 * DAY_MS

/** Never kept on the device: only the settings read them, or they are a question, not data. */
const NOT_KEPT = [
  '/api/notes',
  '/api/notes/{slug}',
  '/api/backups',
  '/api/profile/portion',
  '/api/pantry/use',
]

/** Whether a query is kept, by the path of the API it asks (`['get', '/api/tasks', …]`). */
export function kept(key: readonly unknown[]): boolean {
  const [method, path] = key
  return method === 'get' && typeof path === 'string' && !NOT_KEPT.includes(path)
}

/** What to keep of the queries in memory: those with data, allowed, and seen this month. */
export function toKeep(entries: Entry[], now: number): Entry[] {
  return entries.filter(
    (entry) => entry.data !== undefined && kept(entry.key) && now - entry.updatedAt < ENTRY_MS,
  )
}

/** Whether the app may open as this person without asking the server first. */
export function trusted(session: Session | undefined, now: number): session is Session {
  return session !== undefined && now - session.checkedAt < SESSION_MS
}

/** The entries of a copy that this account, with this API, may see: none of anyone else's. */
export function usable(copy: Copy | undefined, user: User, schema: string, now: number): Entry[] {
  if (!copy || copy.userId !== user.id || copy.schema !== schema) return []
  return toKeep(copy.entries, now)
}
