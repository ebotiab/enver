import { describe, expect, it } from 'vitest'

import type { FlatItem } from '../../api/client'
import { flatGroups, scopeLabel } from './flat'

function item(id: number, status: FlatItem['status']): FlatItem {
  return { id, title: `Cosa ${id}`, notes: '', status, scope: 'common' }
}

describe('flatGroups', () => {
  it('splits the list by state, to do first, leaving out empty states', () => {
    const groups = flatGroups([item(1, 'done'), item(2, 'todo'), item(3, 'todo')])
    expect(groups.map((group) => [group.heading, group.items.map((i) => i.id)])).toEqual([
      ['Por hacer', [2, 3]],
      ['Hechas', [1]],
    ])
  })

  it('has no group for an empty list', () => {
    expect(flatGroups([])).toEqual([])
  })
})

describe('scopeLabel', () => {
  it('names whose a thing is', () => {
    expect(scopeLabel('common')).toBe('Común')
    expect(scopeLabel('personal')).toBe('Personal')
  })
})
