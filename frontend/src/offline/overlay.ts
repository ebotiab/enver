// What the screens show while ticks wait to be sent: the server's data with those ticks on top.
//
// The two are never mixed: the data in the cache stays what the server last said, and the
// waiting changes (queue.ts) are laid over it each time a screen reads it. So a change that the
// server refuses simply stops showing, with nothing to undo, and data that arrives while a
// change waits does not wipe it. Plain logic: each function returns its input untouched when no
// change is about it.
import type { HabitCheck, ShoppingList, Task, Today } from '../api/client'
import type { Change } from './queue'

/** The last state each thing was set to, by what it is about. */
function latest<Kind extends Change['kind'], Key>(
  changes: readonly Change[],
  kind: Kind,
  key: (change: Extract<Change, { kind: Kind }>) => Key | undefined,
): Map<Key, Extract<Change, { kind: Kind }>> {
  const found = new Map<Key, Extract<Change, { kind: Kind }>>()
  for (const change of changes) {
    if (change.kind !== kind) continue
    const about = key(change as Extract<Change, { kind: Kind }>)
    if (about !== undefined) found.set(about, change as Extract<Change, { kind: Kind }>)
  }
  return found
}

/** A list with some of its items replaced; the same list when none is. */
function replaced<Item>(items: Item[], replace: (item: Item) => Item): Item[] {
  let changed = false
  const next = items.map((item) => {
    const other = replace(item)
    if (other !== item) changed = true
    return other
  })
  return changed ? next : items
}

/** Tasks with the waiting ticks on them. */
export function overlayTasks(tasks: Task[], changes: readonly Change[]): Task[] {
  const done = latest(changes, 'task', (change) => change.taskId)
  if (done.size === 0) return tasks
  return replaced(tasks, (task) => {
    const change = done.get(task.id)
    return change && change.done !== task.done ? { ...task, done: change.done } : task
  })
}

/** The day with the waiting ticks on its tasks and on its habits (the ones of that day). */
export function overlayToday(today: Today, changes: readonly Change[]): Today {
  const tasks = overlayTasks(today.tasks, changes)
  const ticked = latest(changes, 'habit', (change) =>
    change.day === today.date ? change.habitId : undefined,
  )
  const habits = replaced(today.habits, (habit) => {
    const change = ticked.get(habit.id)
    return change && change.done !== habit.done ? { ...habit, done: change.done } : habit
  })
  if (tasks === today.tasks && habits === today.habits) return today
  return { ...today, tasks, habits }
}

/** The ticks of the habits' history, with the waiting ones added or taken out. */
export function overlayChecks(checks: HabitCheck[], changes: readonly Change[]): HabitCheck[] {
  const ticked = latest(changes, 'habit', (change) => `${change.habitId}:${change.day}`)
  if (ticked.size === 0) return checks
  const kept = checks.filter(
    (check) => ticked.get(`${check.habit_id}:${check.day}`)?.done !== false,
  )
  const there = new Set(kept.map((check) => `${check.habit_id}:${check.day}`))
  const added = [...ticked.values()]
    .filter((change) => change.done && !there.has(`${change.habitId}:${change.day}`))
    .map((change) => ({ habit_id: change.habitId, day: change.day }))
  if (added.length === 0 && kept.length === checks.length) return checks
  return [...kept, ...added]
}

/**
 * A week's shopping list with the waiting ticks, on its lines and on the things added by hand.
 * Each appears twice in the list (flat, and under its section): both are ticked.
 */
export function overlayShopping(list: ShoppingList, changes: readonly Change[]): ShoppingList {
  const lines = latest(changes, 'line', (change) =>
    change.week === list.week_start ? change.key : undefined,
  )
  const extras = latest(changes, 'extra', (change) => change.extraId)
  if (lines.size === 0 && extras.size === 0) return list
  type Line = ShoppingList['lines'][number]
  type Extra = ShoppingList['extras'][number]
  const line = (item: Line): Line => {
    const change = lines.get(item.key)
    return change && change.checked !== item.checked ? { ...item, checked: change.checked } : item
  }
  const extra = (item: Extra): Extra => {
    const change = extras.get(item.id)
    return change && change.checked !== item.checked ? { ...item, checked: change.checked } : item
  }
  const next = {
    ...list,
    lines: replaced(list.lines, line),
    extras: replaced(list.extras, extra),
    groups: replaced(list.groups, (group) => {
      const groupLines = replaced(group.lines, line)
      const groupExtras = replaced(group.extras, extra)
      return groupLines === group.lines && groupExtras === group.extras
        ? group
        : { ...group, lines: groupLines, extras: groupExtras }
    }),
  }
  const same =
    next.lines === list.lines && next.extras === list.extras && next.groups === list.groups
  return same ? list : next
}
