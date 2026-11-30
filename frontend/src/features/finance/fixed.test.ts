import { describe, expect, test } from 'vitest'

import { describeRecurrence, monthsInOrder } from './fixed'

describe('describeRecurrence', () => {
  test('says how often it falls and from when', () => {
    expect(
      describeRecurrence({ frequency: 'monthly', start_month: '2026-01', end_month: null }),
    ).toBe('Cada mes desde enero de 2026')
    expect(
      describeRecurrence({ frequency: 'yearly', start_month: '2026-03', end_month: null }),
    ).toBe('Cada año en marzo desde 2026')
  })

  test('says until when, when it ends', () => {
    expect(
      describeRecurrence({ frequency: 'monthly', start_month: '2026-01', end_month: '2027-06' }),
    ).toBe('Cada mes de enero de 2026 a junio de 2027')
    expect(
      describeRecurrence({ frequency: 'yearly', start_month: '2026-03', end_month: '2028-03' }),
    ).toBe('Cada año en marzo, de 2026 a 2028')
  })

  test('a single month is said as that month', () => {
    expect(
      describeRecurrence({ frequency: 'monthly', start_month: '2026-05', end_month: '2026-05' }),
    ).toBe('Solo en mayo de 2026')
    expect(
      describeRecurrence({ frequency: 'yearly', start_month: '2026-05', end_month: '2026-12' }),
    ).toBe('Solo en mayo de 2026')
  })
})

describe('monthsInOrder', () => {
  test('accepts an open end or one not before the start', () => {
    expect(monthsInOrder('2026-03', '')).toBe(true)
    expect(monthsInOrder('2026-03', '2026-03')).toBe(true)
    expect(monthsInOrder('2026-03', '2027-01')).toBe(true)
    expect(monthsInOrder('2026-03', '2026-02')).toBe(false)
  })
})
