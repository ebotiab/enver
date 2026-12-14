import { describe, expect, it } from 'vitest'

import { emojiForName, isOneEmoji, recipeEmoji } from './emoji'

describe('emojiForName', () => {
  it('draws a recipe from its name, whatever the case, the accents and the plural', () => {
    expect(emojiForName('Lentejas con verduras')).toBe('🍲')
    expect(emojiForName('SALMÓN al horno')).toBe('🐟')
    expect(emojiForName('Puré de calabaza')).toBe('🥣')
    expect(emojiForName('Ensalada de garbanzos')).toBe('🥗')
  })

  it('lets the first word that is drawn decide', () => {
    expect(emojiForName('Arroz con pollo y brócoli')).toBe('🍚')
    expect(emojiForName('Pollo con arroz')).toBe('🍗')
    expect(emojiForName('Tortilla de calabacín')).toBe('🍳')
    expect(emojiForName('Mi famosa pizza casera')).toBe('🍕')
  })

  it('matches the start of a word, never its middle', () => {
    // "empanada" holds "pan", and "campana" too: neither is bread.
    expect(emojiForName('Empanada gallega')).toBe('🥟')
    expect(emojiForName('Campana')).toBe('')
  })

  it('draws nothing for a name it does not know', () => {
    expect(emojiForName('Cena fuera')).toBe('')
    expect(emojiForName('')).toBe('')
    expect(emojiForName('  ')).toBe('')
  })
})

describe('recipeEmoji', () => {
  it('prefers the emoji saved with the recipe', () => {
    expect(recipeEmoji({ name: 'Lentejas', emoji: '🥘' })).toBe('🥘')
  })

  it('falls back to the name when none is saved', () => {
    expect(recipeEmoji({ name: 'Lentejas', emoji: '' })).toBe('🍲')
    expect(recipeEmoji({ name: 'Lentejas' })).toBe('🍲')
    expect(recipeEmoji({ name: 'Plato sorpresa', emoji: '' })).toBe('')
  })
})

describe('isOneEmoji', () => {
  it.each(['🍲', '☕', '🍽️', '🧑‍🍳', '👩🏽‍🍳', '🇪🇸'])(
    'accepts %s: one emoji, however many characters it takes',
    (emoji) => {
      expect(isOneEmoji(emoji)).toBe(true)
    },
  )

  it.each(['', ' ', 'a', 'Sopa', '7', '🍲🍲', '🍲 ', '🍲a', 'x🍲', '🇪', '🍲\u200d', '°'])(
    'refuses %j: words, spaces, numbers, signs and more than one emoji',
    (text) => {
      expect(isOneEmoji(text)).toBe(false)
    },
  )
})
