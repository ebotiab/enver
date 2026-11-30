import { describe, expect, it } from 'vitest'

import { moveSection } from './sections'

describe('moveSection', () => {
  it('moves a section one place along the route', () => {
    expect(moveSection([1, 2, 3], 3, -1)).toEqual([1, 3, 2])
    expect(moveSection([1, 2, 3], 1, 1)).toEqual([2, 1, 3])
  })

  it('leaves the order as it is at either end or for an unknown section', () => {
    expect(moveSection([1, 2, 3], 1, -1)).toEqual([1, 2, 3])
    expect(moveSection([1, 2, 3], 3, 1)).toEqual([1, 2, 3])
    expect(moveSection([1, 2, 3], 9, 1)).toEqual([1, 2, 3])
  })
})
