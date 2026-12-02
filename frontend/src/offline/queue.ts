// The ticks made without a connection that wait to be sent: the rules, as plain logic.
// outbox.ts keeps the queue on the device and sends it.
//
// The rules (docs/design.md, "Rules the code keeps"):
//
// - Only a change that sets a state and can be repeated without harm waits here: a task done or
//   not, a habit ticked on a day or not, a line of the shopping list bought or not. Nothing that
//   adds (the pantry) or creates a row does.
// - Each change belongs to the account that made it; another account never sends it.
// - The last change to one thing replaces an earlier one that has not left yet: ticking and
//   unticking a line sends one request, not two.
// - A change leaves the queue when the server answered it. If the server refused it, it is
//   noted with its name to be shown, never dropped in silence.
// - A server that fails (a 5xx) has not refused anything: everything waits, in order, and is
//   tried again later. Only a change that has waited a whole day for a server that answers
//   with errors is given up on, and told like a refusal.

/** One thing set to one state. */
export type Change =
  | { kind: 'task'; taskId: number; done: boolean }
  | { kind: 'habit'; habitId: number; day: string; done: boolean }
  | { kind: 'line'; week: string; key: string; checked: boolean }
  | { kind: 'extra'; extraId: number; name: string; checked: boolean }

/** A change that waits to be sent. */
export type Pending = {
  id: string
  /** Whose it is. */
  userId: number
  change: Change
  /** What the person ticked, in their words: "Renovar el abono". */
  label: string
  /** When it was made, in ms: one the server keeps failing to take does not wait for ever. */
  at: number
  /** Whether it was tried and could not be sent: from then on the person is told it waits. */
  waited: boolean
}

/** A change the server refused, kept to be told to whoever made it. */
export type Refused = { id: string; userId: number; label: string }

export type Queue = { pending: Pending[]; refused: Refused[] }

export const EMPTY: Queue = { pending: [], refused: [] }

/** How long a change waits for a server that answers with errors before it is given up on. */
export const GIVE_UP_MS = 24 * 60 * 60 * 1000

/** The kinds of change this version knows how to send. */
const KINDS: readonly string[] = ['task', 'habit', 'line', 'extra'] satisfies Change['kind'][]

/** What a change is about: two changes with the same target are about the same thing. */
export function target(change: Change): string {
  switch (change.kind) {
    case 'task':
      return `task:${change.taskId}`
    case 'habit':
      return `habit:${change.habitId}:${change.day}`
    case 'line':
      return `line:${change.week}:${change.key}`
    case 'extra':
      return `extra:${change.extraId}`
  }
}

/**
 * The queue with one more change. It takes the place of an earlier one about the same thing,
 * unless that one is being sent right now (`sending`): its answer is still to come, so the new
 * one goes after it.
 */
export function add(queue: Queue, next: Pending, sending: string | null): Queue {
  const about = target(next.change)
  const pending = queue.pending.filter(
    (waiting) => waiting.id === sending || target(waiting.change) !== about,
  )
  return { ...queue, pending: [...pending, next] }
}

/** What the server's answer to a change means for it. */
export type Outcome =
  /** Taken. */
  | 'sent'
  /** No answer: there is no connection. It waits, and so do the ones behind it. */
  | 'offline'
  /** Nobody is signed in any more (401). It waits for the person to sign in again. */
  | 'signed-out'
  /** The server failed (5xx, or asked to wait). It waits, and so do the ones behind it. */
  | 'retry'
  /** The server refused it (the task is gone, the request is wrong): it will never be taken. */
  | 'refused'

/** The outcome of a change from the status of its answer (`null`: it got none). */
export function outcomeOf(status: number | null): Outcome {
  if (status === null) return 'offline'
  if (status >= 200 && status < 300) return 'sent'
  if (status === 401) return 'signed-out'
  if (status >= 500 || status === 408 || status === 429) return 'retry'
  return 'refused'
}

/** Whether sending goes on to the next change after this outcome, or stops until later. */
export function goesOn(outcome: Outcome): boolean {
  return outcome === 'sent' || outcome === 'refused'
}

/** The queue after the server answered the change `id` (or did not), at the time `now`. */
export function settle(queue: Queue, id: string, outcome: Outcome, now: number): Queue {
  const waiting = queue.pending.find((pending) => pending.id === id)
  if (!waiting) return queue
  const others = queue.pending.filter((pending) => pending.id !== id)
  if (outcome === 'sent') return { ...queue, pending: others }
  const refused = { id, userId: waiting.userId, label: waiting.label }
  if (outcome === 'refused') return { pending: others, refused: [...queue.refused, refused] }
  // Not sent. If the person has since set the same thing again, this one is history: sending
  // it later would put an old state over the new one.
  const about = target(waiting.change)
  const position = queue.pending.indexOf(waiting)
  if (queue.pending.some((later, index) => index > position && target(later.change) === about)) {
    return { ...queue, pending: others }
  }
  if (outcome === 'retry' && now - waiting.at >= GIVE_UP_MS) {
    return { pending: others, refused: [...queue.refused, refused] }
  }
  return queue
}

/** The queue as one account may see and send it: nothing of anyone else's. */
export function ownedBy(queue: Queue, userId: number): Queue {
  const pending = queue.pending.filter((waiting) => waiting.userId === userId)
  const refused = queue.refused.filter((told) => told.userId === userId)
  const same = pending.length === queue.pending.length && refused.length === queue.refused.length
  return same ? queue : { pending, refused }
}

/** The queue once sending stopped: whatever is left in it is waiting, and is said to be. */
export function held(queue: Queue): Queue {
  if (queue.pending.every((waiting) => waiting.waited)) return queue
  return { ...queue, pending: queue.pending.map((waiting) => ({ ...waiting, waited: true })) }
}

/** How many changes the person should be told are waiting. One just made is not, yet. */
export function waitingCount(queue: Queue): number {
  return queue.pending.filter((waiting) => waiting.waited).length
}

/** The queue once the person has been told what was refused. */
export function dismissed(queue: Queue): Queue {
  return queue.refused.length === 0 ? queue : { ...queue, refused: [] }
}

/** The queue as read from the device: anything that is not a queue is an empty one. */
export function parse(text: string | null): Queue {
  try {
    const value = JSON.parse(text ?? 'null') as Partial<Queue> | null
    if (value && Array.isArray(value.pending) && Array.isArray(value.refused)) {
      // A change of a kind this version does not know (an older or newer one wrote it) could
      // never be sent, and would hold back everything behind it.
      const pending = value.pending.filter((waiting) => KINDS.includes(waiting.change?.kind))
      return { pending, refused: value.refused }
    }
  } catch {
    // Not JSON: nothing to keep.
  }
  return EMPTY
}
