import { describe, expect, it } from 'vitest'

import {
  addDays,
  addMonths,
  formatLongDay,
  formatMoment,
  formatMonth,
  formatMonthName,
  formatRelativeDay,
  formatDayNumber,
  formatDuration,
  formatSpan,
  formatTime,
  formatWeek,
  isoWeekday,
  mondayOf,
  monthGrid,
  parseDay,
  weekDays,
} from './dates'

describe('dates', () => {
  it('adds days across months, years and clock changes', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    // Europe changes its clocks on the last Sunday of March and October.
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addDays('2026-10-25', 1)).toBe('2026-10-26')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('names weekdays the ISO way, Monday first', () => {
    expect(isoWeekday('2026-11-30')).toBe(1)
    expect(isoWeekday('2026-12-06')).toBe(7)
    expect(mondayOf('2026-12-06')).toBe('2026-11-30')
    expect(mondayOf('2026-11-30')).toBe('2026-11-30')
    expect(weekDays('2026-11-30').at(-1)).toBe('2026-12-06')
  })

  it('draws a month as whole weeks from Monday to Sunday', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const december = monthGrid('2026-12')
    expect(december).toHaveLength(5)
    expect(december[0]?.[0]).toBe('2026-11-30')
    expect(december.at(-1)?.at(-1)).toBe('2027-01-03')
    expect(december.every((week) => week.length === 7)).toBe(true)
    // February 2027 starts on a Monday and has exactly four weeks.
    expect(monthGrid('2027-02')).toHaveLength(4)
    expect(monthGrid('2027-02').at(-1)?.at(-1)).toBe('2027-02-28')
    // March 2026 starts on a Sunday: six rows, across the clock change.
    const march = monthGrid('2026-03')
    expect(march).toHaveLength(6)
    expect(march[0]?.[0]).toBe('2026-02-23')
    expect(march.at(-1)?.at(-1)).toBe('2026-04-05')
  })

  it('reads a day only when it exists', () => {
    expect(parseDay('2026-12-15')).toBe('2026-12-15')
    expect(parseDay('2026-02-31')).toBeNull()
    expect(parseDay('2026-12')).toBeNull()
    expect(parseDay('mañana')).toBeNull()
    expect(parseDay(null)).toBeNull()
  })

  it('moves between months', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
  })

  it('writes days the way people say them in Spanish', () => {
    expect(formatLongDay('2026-11-30')).toBe('Lunes, 30 de noviembre')
    expect(formatMonth('2026-11')).toBe('Noviembre de 2026')
    expect(formatMonthName('2026-03')).toBe('marzo')
    expect(formatWeek('2026-11-30')).toBe('Semana del 30 nov al 6 dic')
    expect(formatTime('14:05:00')).toBe('14:05')
  })

  it('writes a moment in the time zone of the person', () => {
    expect(formatMoment('2026-11-30T02:05:00Z', 'Europe/Madrid')).toBe('30 nov 2026, 3:05')
    expect(formatMoment('2026-07-01T22:30:00Z', 'Europe/Madrid')).toBe('2 jul 2026, 0:30')
  })

  it('says today, tomorrow and yesterday', () => {
    expect(formatRelativeDay('2026-11-30', '2026-11-30')).toBe('Hoy')
    expect(formatRelativeDay('2026-12-01', '2026-11-30')).toBe('Mañana')
    expect(formatRelativeDay('2026-11-29', '2026-11-30')).toBe('Ayer')
    expect(formatRelativeDay('2026-12-04', '2026-11-30')).toBe('vie 4 dic')
  })
})

describe('formatSpan', () => {
  it('gives the hours from one instant to another where the person is', () => {
    expect(formatSpan('2026-11-30T17:05:00Z', '2026-11-30T17:51:00Z', 'Europe/Madrid')).toBe(
      '18:05 – 18:51',
    )
  })

  it('gives one time when both fall in the same minute', () => {
    expect(formatSpan('2026-11-30T17:05:00Z', '2026-11-30T17:05:40Z', 'Europe/Madrid')).toBe(
      '18:05',
    )
  })
})

describe('formatDuration', () => {
  it('writes minutes, and hours past the hour', () => {
    expect(formatDuration(1)).toBe('1 min')
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(60)).toBe('1 h')
    expect(formatDuration(125)).toBe('2 h 5 min')
  })
})

describe('formatDayNumber', () => {
  it('writes the day of the month alone', () => {
    expect(formatDayNumber('2026-11-02')).toBe('2')
    expect(formatDayNumber('2026-11-23')).toBe('23')
  })
})
