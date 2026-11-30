import { describe, expect, test } from 'vitest'

import { decodeFile, importErrorMessage } from './importCsv'

describe('decodeFile', () => {
  test('reads UTF-8', () => {
    const bytes = new TextEncoder().encode('Panadería').buffer as ArrayBuffer
    expect(decodeFile(bytes)).toBe('Panadería')
  })

  test('falls back to Windows-1252', () => {
    // "Panadería" in Windows-1252: í is the single byte 0xED, invalid as UTF-8.
    const bytes = new Uint8Array([0x50, 0x61, 0x6e, 0x61, 0x64, 0x65, 0x72, 0xed, 0x61])
    expect(decodeFile(bytes.buffer)).toBe('Panadería')
  })
})

describe('importErrorMessage', () => {
  test('names the missing columns in Spanish', () => {
    const error = { detail: { code: 'missing_columns', missing: ['amount'] }, status: 422 }
    expect(importErrorMessage(error)).toContain('faltan columnas: importe')
  })

  test('points at the bad line', () => {
    expect(importErrorMessage({ detail: { code: 'bad_date', line: 7 } })).toContain('línea 7')
  })

  test('says the limit', () => {
    expect(importErrorMessage({ detail: { code: 'too_many_rows' } })).toContain('1000')
  })

  test('falls back for anything else', () => {
    expect(importErrorMessage(null)).toBe('No se ha podido leer el archivo. Inténtalo de nuevo.')
    expect(importErrorMessage({ detail: { code: 'unreadable' } })).toBe(
      'El archivo no parece un CSV de movimientos.',
    )
  })
})
