import { describe, expect, it } from 'vitest'

import { barHeight } from './bars'

describe('barHeight', () => {
  it('makes a bar with something clearly taller than the stub of a period with nothing', () => {
    expect(barHeight(0, 14)).toBe('3px')
    expect(barHeight(1, 14)).toBe(`max(8px, calc((100% - 1.5rem) * ${1 / 14}))`)
    expect(barHeight(14, 14)).toBe('max(8px, calc((100% - 1.5rem) * 1))')
  })
})
