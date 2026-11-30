import { describe, expect, it } from 'vitest'

import { formatCountdown, secondsLeft } from './countdown'

describe('countdown', () => {
  it('counts from the clock, rounding up and stopping at zero', () => {
    expect(secondsLeft(10_000, 4_500)).toBe(6)
    expect(secondsLeft(10_000, 10_000)).toBe(0)
    expect(secondsLeft(10_000, 99_000)).toBe(0)
  })

  it('formats minutes and seconds, and hours when there are any', () => {
    expect(formatCountdown(300)).toBe('5:00')
    expect(formatCountdown(7)).toBe('0:07')
    expect(formatCountdown(3900)).toBe('1:05:00')
  })
})
