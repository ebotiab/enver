import { describe, expect, it } from 'vitest'

import { pendingNote, sharedNote } from './shared'

// Intl separates the amount from the symbol with a no-break space.
const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ')

const rent = {
  amount_cents: 90000,
  own_cents: 30000,
  split_count: 3,
  paid_by_me: true,
  settled: false,
}

describe('sharedNote', () => {
  it('says between how many and what part is yours', () => {
    expect(plain(sharedNote(rent, 'EUR'))).toBe('Compartido entre 3, tu parte 300,00 €')
  })

  it('says nothing of a movement that is not shared', () => {
    const coffee = { ...rent, own_cents: 90000, split_count: null }
    expect(sharedNote(coffee, 'EUR')).toBeNull()
  })
})

describe('pendingNote', () => {
  it('counts what the others owe of what you paid', () => {
    expect(plain(pendingNote(rent, 'EUR'))).toBe('Te deben 600,00 €')
  })

  it('counts your share of what someone else paid', () => {
    expect(plain(pendingNote({ ...rent, paid_by_me: false }, 'EUR'))).toBe('Debes 300,00 €')
  })

  it('has nothing pending once settled', () => {
    expect(pendingNote({ ...rent, settled: true }, 'EUR')).toBe('Saldado')
  })
})
