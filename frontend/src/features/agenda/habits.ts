// What the habits tab draws: the last weeks of each habit, day by day, and its streaks in words.
import type { Habit, HabitCheck } from '../../api/client'
import { addDays, formatLongDay, isoWeekday, mondayOf, weekDays } from '../../lib/dates'

/** How many weeks the history shows, the current one included. */
export const HISTORY_WEEKS = 12

/**
 * What a day of a habit's history was:
 * done (ticked), missed (due, past and not ticked), today (due and not ticked yet), off (not
 * due), none (before the habit existed) and future.
 */
export type DayMark = 'done' | 'missed' | 'today' | 'off' | 'none' | 'future'

/** The weeks, Monday to Sunday and oldest first, that end with the week of `today`. */
export function historyWeeks(today: string, weeks = HISTORY_WEEKS): string[][] {
  const first = addDays(mondayOf(today), -7 * (weeks - 1))
  return Array.from({ length: weeks }, (_, index) => weekDays(addDays(first, 7 * index)))
}

/** The days each habit was ticked, by habit id. */
export function ticksByHabit(checks: readonly HabitCheck[]): Map<number, Set<string>> {
  const byHabit = new Map<number, Set<string>>()
  for (const check of checks) {
    const days = byHabit.get(check.habit_id) ?? new Set<string>()
    days.add(check.day)
    byHabit.set(check.habit_id, days)
  }
  return byHabit
}

export function dayMark(
  habit: Pick<Habit, 'weekdays' | 'since'>,
  day: string,
  today: string,
  ticked: boolean,
): DayMark {
  if (day > today) return 'future'
  if (ticked) return 'done'
  if (day < habit.since) return 'none'
  if (!habit.weekdays.includes(isoWeekday(day))) return 'off'
  return day === today ? 'today' : 'missed'
}

const MARK_WORDS: Record<DayMark, string> = {
  done: 'hecho',
  missed: 'sin hacer',
  today: 'pendiente',
  off: 'no toca',
  none: 'antes de empezar',
  future: 'todavía no',
}

/** "Lunes, 30 de noviembre: hecho": what a screen reader says for a day of the history. */
export function dayMarkLabel(day: string, mark: DayMark): string {
  return `${formatLongDay(day)}: ${MARK_WORDS[mark]}`
}

function days(count: number): string {
  return count === 1 ? '1 día' : `${count} días`
}

/** "Racha de 3 días · mejor 12 días", or that there is none yet. */
export function streakLabel(habit: Pick<Habit, 'current_streak' | 'best_streak'>): string {
  const best = habit.best_streak > habit.current_streak ? ` · mejor ${days(habit.best_streak)}` : ''
  if (habit.current_streak === 0)
    return habit.best_streak === 0 ? 'Sin racha todavía' : `Sin racha${best}`
  return `Racha de ${days(habit.current_streak)}${best}`
}
