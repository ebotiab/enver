import { describe, expect, it } from 'vitest'

import { SLUG_PATTERN, slugify } from './slug'

describe('slugify', () => {
  it('drops accents, case and punctuation', () => {
    expect(slugify('Cómo trabajo')).toBe('como-trabajo')
    expect(slugify('  Plan: año 2027 (borrador)  ')).toBe('plan-ano-2027-borrador')
    expect(slugify('¿?')).toBe('')
  })

  it('stays within 80 characters without a trailing hyphen', () => {
    const slug = slugify(`${'a'.repeat(79)} b`)
    expect(slug).toBe('a'.repeat(79))
    expect(new RegExp(`^${SLUG_PATTERN}$`).test(slug)).toBe(true)
  })
})
