// The ticks made without a connection: kept on the device and sent when the connection is back.
// queue.ts has the rules; this file keeps the queue (in localStorage, written at once: a phone
// may close the app right after a tick) and sends it.
//
// Every tick goes through here, with or without a connection: with one it is sent at once, so
// there is one path to keep right. The screens show the waiting ticks over the server's data
// (overlay.ts) by reading `usePending`.
//
// The queue on the device is the truth, not the one in memory: every change to it starts from
// what is stored, so that two windows of the same browser never undo each other's.
import { onlineManager } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'

import { api, queryClient } from '../api/client'
import type { HabitCheck, ShoppingList, Task, Today } from '../api/client'
import { overlayChecks, overlayShopping, overlayTasks, overlayToday } from './overlay'
import {
  add,
  dismissed,
  EMPTY,
  goesOn,
  held,
  outcomeOf,
  ownedBy,
  parse,
  settle,
  waitingCount,
  type Change,
  type Outcome,
  type Pending,
  type Queue,
} from './queue'

const KEY = 'enver:outbox'
/** How long one change waits for the server's answer. */
const PATIENCE_MS = 10_000
/** How long until what waits is tried again by itself: this at first, then twice as long. */
const AGAIN_MS = 15_000
const AGAIN_AT_MOST_MS = 120_000

/** Whose queue this is: only they see it and send it. Nobody, when nobody is signed in. */
let owner: number | null = null
let queue: Queue = EMPTY
let changes: readonly Change[] = []
/** The change whose answer is awaited right now. */
let sending: string | null = null
let flushing = false
/** A change arrived while the queue was being sent: send again when that is over. */
let more = false
/** The device refused the last write: the queue in memory is all there is. */
let unsaved = false
let again: ReturnType<typeof setTimeout> | undefined
/** How many times in a row sending stopped with something left. */
let stops = 0
let listening = false
const listeners = new Set<() => void>()

/** How a tick ended for whoever made it: sent at once, left waiting, or refused. */
export type Sent = 'sent' | 'waiting' | 'refused'
const asked = new Map<string, (sent: Sent) => void>()

function answer(id: string, sent: Sent) {
  asked.get(id)?.(sent)
  asked.delete(id)
}

/** The queue of `userId` as the device has it (as memory has it, if the device takes no writes). */
function stored(userId: number): Queue {
  if (unsaved) return queue
  try {
    return ownedBy(parse(localStorage.getItem(KEY)), userId)
  } catch {
    return queue
  }
}

/** Shows a queue to the screens, without writing it. */
function show(next: Queue) {
  if (next === queue) return
  queue = next
  changes = next.pending.map((waiting) => waiting.change)
  for (const listener of listeners) listener()
}

function write(next: Queue) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
    unsaved = false
  } catch {
    // No storage, or it is full: from here on the queue lives in memory, as long as the page.
    unsaved = true
  }
  show(next)
}

/** Changes the queue of `userId`, starting from what the device has. */
function update(userId: number, change: (queue: Queue) => Queue) {
  const before = stored(userId)
  const after = change(before)
  if (after === before) show(after)
  else write(after)
}

/** The request that says a change to the server. */
function request(change: Change, signal: AbortSignal | undefined) {
  switch (change.kind) {
    case 'task':
      return api.PUT('/api/tasks/{task_id}/done', {
        params: { path: { task_id: change.taskId } },
        body: { done: change.done },
        signal,
      })
    case 'habit': {
      const params = { path: { habit_id: change.habitId, day: change.day } }
      return change.done
        ? api.PUT('/api/habits/{habit_id}/checks/{day}', { params, signal })
        : api.DELETE('/api/habits/{habit_id}/checks/{day}', { params, signal })
    }
    case 'line':
      return api.PUT('/api/shopping/{week}/checks', {
        params: { path: { week: change.week } },
        body: { key: change.key, checked: change.checked },
        signal,
      })
    case 'extra':
      return api.PUT('/api/shopping/extras/{extra_id}', {
        params: { path: { extra_id: change.extraId } },
        body: { name: change.name, checked: change.checked },
        signal,
      })
  }
}

async function deliver(change: Change): Promise<Outcome> {
  try {
    const signal =
      typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(PATIENCE_MS) : undefined
    const { response } = await request(change, signal)
    return outcomeOf(response.status)
  } catch {
    // No answer, or none in time: as good as no connection.
    onlineManager.setOnline(false)
    return 'offline'
  }
}

/** Whether a query of the habits' history covers a day (`['get', path, { params }]`). */
function covers(key: readonly unknown[], day: string): boolean {
  const range = (key[2] as { params?: { query?: { start?: string; end?: string } } } | undefined)
    ?.params?.query
  return (
    range?.start !== undefined && range.end !== undefined && range.start <= day && day <= range.end
  )
}

/**
 * Writes a change the server took into the data in memory, the same way it was shown while it
 * waited: between leaving the queue and the fresh data arriving, the tick does not flicker.
 * Only the data it changes is touched, and it keeps the time it arrived at: it is still what
 * the server said then, with one thing known to be newer.
 */
function confirm(change: Change) {
  const one = [change]
  function apply<Data>(
    path: string,
    overlay: (old: Data) => Data,
    applies: (key: readonly unknown[]) => boolean = () => true,
  ) {
    for (const query of queryClient.getQueryCache().findAll()) {
      const old = query.state.data as Data | undefined
      if (query.queryKey[1] !== path || old === undefined || !applies(query.queryKey)) continue
      const next = overlay(old)
      if (next !== old) {
        queryClient.setQueryData(query.queryKey, next, { updatedAt: query.state.dataUpdatedAt })
      }
    }
  }
  apply<Today>('/api/today', (old) => overlayToday(old, one))
  apply<Task[]>('/api/tasks', (old) => overlayTasks(old, one))
  apply<ShoppingList>('/api/shopping/{week}', (old) => overlayShopping(old, one))
  if (change.kind === 'habit') {
    apply<HabitCheck[]>(
      '/api/habits/checks',
      (old) => overlayChecks(old, one),
      (key) => covers(key, change.day),
    )
  }
}

async function sendAll(mine: number): Promise<boolean> {
  const tried = new Set<string>()
  let sentAny = false
  for (;;) {
    // Signed out, or someone else in: the queue is no longer this one's to show or send.
    if (owner !== mine) break
    // Another window may have added to the queue, or sent part of it.
    show(stored(mine))
    const next = queue.pending.find((waiting) => !tried.has(waiting.id))
    if (!next) break
    tried.add(next.id)
    sending = next.id
    const outcome = await deliver(next.change)
    sending = null
    if (owner !== mine) break
    if (outcome === 'sent') {
      confirm(next.change)
      sentAny = true
    }
    update(mine, (now) => settle(now, next.id, outcome, Date.now()))
    if (!goesOn(outcome)) {
      // Nothing more leaves for now: what is left waits, and the person is told so, at once.
      update(mine, held)
      for (const id of [...asked.keys()]) answer(id, 'waiting')
      break
    }
    answer(next.id, outcome === 'sent' ? 'sent' : 'refused')
  }
  return sentAny
}

/** Sends what waits, in order, until the queue is empty or something stops it. */
export async function flush(): Promise<void> {
  if (owner === null) return
  if (flushing) {
    more = true
    return
  }
  flushing = true
  more = false
  clearTimeout(again)
  const mine = owner
  let sentAny = false
  try {
    // One window at a time, where the browser can arrange it.
    sentAny = navigator.locks
      ? await navigator.locks.request('enver-outbox', () => sendAll(mine))
      : await sendAll(mine)
  } finally {
    sending = null
    flushing = false
    // Like any change that was saved: ask again for what is on screen.
    if (sentAny) void queryClient.invalidateQueries()
    if (more && owner !== null) {
      void flush()
    } else if (owner === mine) {
      // Whatever was asked about and not answered is waiting.
      for (const id of [...asked.keys()]) answer(id, 'waiting')
      if (queue.pending.length === 0) {
        stops = 0
      } else {
        // Try again by itself, less and less often: the connection may come back without the
        // browser saying so (a phone that claimed to be online all along).
        update(mine, held)
        again = setTimeout(() => void flush(), Math.min(AGAIN_MS * 2 ** stops, AGAIN_AT_MOST_MS))
        stops += 1
      }
    }
  }
}

function listen() {
  if (listening) return
  listening = true
  onlineManager.subscribe((online) => {
    if (online) void flush()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void flush()
  })
  // Another window of the same browser changed the queue.
  window.addEventListener('storage', (event) => {
    if (event.key === KEY && owner !== null) show(stored(owner))
  })
}

/** Someone is signed in: the queue is theirs. What another account left waiting is dropped. */
export function open(userId: number): void {
  owner = userId
  stops = 0
  listen()
  let kept: Queue = EMPTY
  try {
    kept = parse(localStorage.getItem(KEY))
  } catch {
    // No storage: nothing was kept.
  }
  const own = ownedBy(kept, userId)
  if (own === kept) show(own)
  else write(own)
  void flush()
}

/** Whether the queue is this account's right now. */
export function isOpenFor(userId: number): boolean {
  return owner === userId
}

/**
 * Nobody is signed in any more, but the session only ended (it was not signed out): what waits
 * stays on the device for when the same person signs in again, and nobody sees it meanwhile.
 */
export function close(): void {
  owner = null
  clearTimeout(again)
  for (const id of [...asked.keys()]) answer(id, 'waiting')
  show(EMPTY)
}

/** The person signed out: nothing of theirs stays. */
export function clear(): void {
  owner = null
  clearTimeout(again)
  for (const id of [...asked.keys()]) answer(id, 'waiting')
  write(EMPTY)
}

/** Sets one thing to one state: shown at once, sent now if there is a connection. */
export function send(change: Change, label: string): Promise<Sent> {
  const mine = owner
  if (mine === null) return Promise.resolve('refused')
  const id =
    typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`
  const next: Pending = { id, userId: mine, change, label, at: Date.now(), waited: false }
  update(mine, (now) => add(now, next, sending))
  // A change this one took the place of will never be answered.
  for (const waiting of [...asked.keys()]) {
    if (!queue.pending.some((pending) => pending.id === waiting)) answer(waiting, 'waiting')
  }
  const sent = new Promise<Sent>((resolve) => asked.set(id, resolve))
  // A new tick is a reason to try at once, whatever the wait had grown to.
  stops = 0
  void flush()
  return sent
}

/** The person has read what was refused. */
export function dismiss(): void {
  if (owner !== null) update(owner, dismissed)
}

/** How many changes are in the queue, sent or not yet tried. */
export function waiting(): number {
  return queue.pending.length
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The changes that wait, for a screen to lay over its data (overlay.ts). */
export function usePending(): readonly Change[] {
  return useSyncExternalStore(subscribe, () => changes)
}

/** The queue, for the notice that says what waits and what was refused. */
export function useOutbox(): Queue {
  return useSyncExternalStore(subscribe, () => queue)
}

/** How many changes the person is told are waiting (queue.ts, `waitingCount`). */
export function useWaiting(): number {
  return waitingCount(useOutbox())
}
