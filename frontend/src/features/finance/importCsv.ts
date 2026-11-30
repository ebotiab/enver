// Importing a bank's CSV: reading the file and wording why the API refused it. The API reads the
// CSV itself (backend/src/enver/bank_csv.py); this only gets the text there and the answer back.

/**
 * The text of a file as a bank exports it: UTF-8 when it is, otherwise Windows-1252, the
 * encoding of many Spanish banks' exports (so "Panadería" keeps its accent).
 */
export function decodeFile(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

const COLUMN_NAMES: Record<string, string> = {
  date: 'fecha',
  description: 'concepto',
  amount: 'importe',
}

/** What to tell the person when the API refuses a file (422 with `detail.code`). */
export function importErrorMessage(error: unknown): string {
  const detail =
    typeof error === 'object' && error !== null && 'detail' in error ? error.detail : null
  if (typeof detail !== 'object' || detail === null || !('code' in detail)) {
    return 'No se ha podido leer el archivo. Inténtalo de nuevo.'
  }
  const line = 'line' in detail && typeof detail.line === 'number' ? detail.line : null
  const missing =
    'missing' in detail && Array.isArray(detail.missing)
      ? detail.missing.map((name) => COLUMN_NAMES[String(name)] ?? String(name))
      : []
  switch (detail.code) {
    case 'missing_columns':
      return `Al archivo le faltan columnas: ${missing.join(', ')}. Hacen falta la fecha, el concepto y el importe.`
    case 'too_many_rows':
      return 'El archivo tiene más de 1000 movimientos. Divídelo en partes más pequeñas.'
    case 'empty':
      return 'El archivo no tiene movimientos.'
    case 'bad_date':
      return `No se entiende la fecha de la línea ${line}. Usa dd/mm/aaaa o aaaa-mm-dd.`
    case 'bad_amount':
      return `No se entiende el importe de la línea ${line}.`
    default:
      return 'El archivo no parece un CSV de movimientos.'
  }
}
