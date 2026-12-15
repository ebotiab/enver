import { describe, expect, it } from 'vitest'

import type { PantryItem } from '../../api/client'
import { atHome, nameKey, stretchAmount } from './stretch'

const item = (name: string, quantity: number | null, unit: string): PantryItem => ({
  id: 1,
  name,
  quantity,
  unit,
  note: '',
  updated_at: '2026-11-30T10:00:00Z',
  section_id: null,
})

describe('atHome', () => {
  it('says what the pantry has in the same unit, ignoring case and spaces', () => {
    expect(
      atHome({ name: ' arroz  integral', quantity: 40, unit: 'G' }, [
        item('Arroz integral', 500, 'g'),
      ]),
    ).toBe('En la despensa: 500 g')
  })

  it('names what there is in another unit, without converting it', () => {
    expect(atHome({ name: 'Arroz', quantity: 40, unit: 'g' }, [item('Arroz', 1, 'kg')])).toBe(
      'En la despensa: 1 kg',
    )
  })

  it('says there is some when the pantry keeps no amount', () => {
    expect(atHome({ name: 'Pan', quantity: null, unit: '' }, [item('Pan', null, '')])).toBe(
      'Hay en la despensa',
    )
  })

  it('says when it has run out or is not there', () => {
    expect(atHome({ name: 'Huevo', quantity: 1, unit: 'ud' }, [item('Huevo', 0, 'ud')])).toBe(
      'Se ha acabado',
    )
    expect(atHome({ name: 'Huevo', quantity: 1, unit: 'ud' }, [])).toBe('No hay en la despensa')
  })
})

describe('stretchAmount', () => {
  it('writes the amount for one more serving, or to taste', () => {
    expect(stretchAmount({ name: 'Arroz', quantity: 40, unit: 'g' })).toBe('40 g')
    expect(stretchAmount({ name: 'Pan', quantity: null, unit: '' })).toBe('al gusto')
  })
})

describe('nameKey', () => {
  it('keeps names as the pantry does', () => {
    expect(nameKey('  Aceite   de OLIVA ')).toBe('aceite de oliva')
  })
})
