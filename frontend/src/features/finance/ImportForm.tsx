// Importing movements from a bank's CSV, in two steps: choose the file (or paste it), then
// review every row (whether to import it, its kind, its category) before anything is saved.
import { useRef, useState, type FormEvent } from 'react'

import { $api, api, type Category, type ImportPreview } from '../../api/client'
import { useCurrency } from '../../app/session'
import { formatShortDay } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { FormActions, SelectField, TextAreaField } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { toast } from '../../ui/toast'
import { incomeSources } from './categories'
import { importAccounts, importedUntil, lastImported } from './accounts'
import { decodeFile, importErrorMessage } from './importCsv'
import { KIND_LABELS } from './labels'
import { movementAmount } from './month'

/** Larger files are refused by the API; say so before sending them. */
const MAX_BYTES = 2_000_000

export function ImportForm({ onDone }: { onDone: () => void }) {
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  return preview ? (
    <Review preview={preview} onBack={() => setPreview(null)} onDone={onDone} />
  ) : (
    <Choose onRead={setPreview} />
  )
}

function Choose({ onRead }: { onRead: (preview: ImportPreview) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)

  async function read(content: string) {
    setReading(true)
    setError(null)
    try {
      const { data, error: refusal } = await api.POST('/api/transactions/import/preview', {
        body: { text: content },
      })
      if (!data) setError(importErrorMessage(refusal))
      else if (data.rows.length === 0) setError('El archivo no tiene movimientos que importar.')
      else onRead(data)
    } catch {
      setError(importErrorMessage(null))
    } finally {
      setReading(false)
    }
  }

  async function choose(chosen: File | undefined) {
    if (!chosen) return
    if (chosen.size > MAX_BYTES) {
      setError('El archivo es demasiado grande. Divídelo en partes más pequeñas.')
      return
    }
    await read(decodeFile(await chosen.arrayBuffer()))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void read(text)
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-ink-soft">
        Sube el CSV que exporta tu banco o pega su contenido. Antes de guardar verás qué se va a
        importar, y podrás cambiarlo.
      </p>
      <div>
        <Button variant="outline" disabled={reading} onClick={() => file.current?.click()}>
          Elegir archivo…
        </Button>
        <input
          ref={file}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
          aria-label="Archivo CSV"
          className="hidden"
          onChange={(event) => {
            const chosen = event.target.files?.[0]
            event.target.value = ''
            void choose(chosen)
          }}
        />
      </div>
      <TextAreaField
        label="O pega el contenido"
        rows={5}
        className="font-mono text-sm"
        placeholder="Fecha;Concepto;Importe"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <FormActions>
        <Button type="submit" disabled={reading || !text.trim()}>
          Revisar
        </Button>
      </FormActions>
    </form>
  )
}

type Row = ImportPreview['rows'][number]

function Review({
  preview,
  onBack,
  onDone,
}: {
  preview: ImportPreview
  onBack: () => void
  onDone: () => void
}) {
  const categories = $api.useQuery('get', '/api/categories')
  const sources = $api.useQuery('get', '/api/categories', {
    params: { query: { kind: 'income' } },
  })
  const accounts = $api.useQuery('get', '/api/accounts')
  // Nothing is imported before the accounts are known: the file would go to none unsaid.
  const offered = importAccounts(accounts.data ?? [])
  // The account the file is of: the one imported last, until the person chooses ('' is none).
  const [picked, setPicked] = useState<number | '' | null>(null)
  const accountId = picked ?? lastImported(offered)?.id ?? ''
  const account = offered.find((each) => each.id === accountId)
  const until = account ? importedUntil(account) : null
  const [rows, setRows] = useState<Row[]>(preview.rows)
  const save = $api.useMutation('post', '/api/transactions/import')
  const chosen = rows.filter((row) => row.selected)
  const duplicates = rows.filter((row) => row.duplicate).length

  function change(index: number, changes: Partial<Row>) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, ...changes } : row)))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate(
      {
        body: {
          rows: chosen.map(({ day, description, amount_cents, kind, category_id }) => ({
            day,
            description,
            amount_cents,
            kind,
            category_id,
            account: '',
          })),
          ...(account && { account_id: account.id }),
        },
      },
      {
        onSuccess: ({ imported }) => {
          toast(imported === 1 ? '1 movimiento importado.' : `${imported} movimientos importados.`)
          onDone()
        },
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div className="text-ink-soft">
        <p>
          {rows.length === 1 ? '1 movimiento' : `${rows.length} movimientos`} en el archivo. Se
          importan los marcados.
        </p>
        {duplicates > 0 && (
          <p>
            {duplicates === 1
              ? '1 parece ya anotado y queda sin marcar.'
              : `${duplicates} parecen ya anotados y quedan sin marcar.`}
          </p>
        )}
        {preview.skipped > 0 && (
          <p>
            {preview.skipped === 1
              ? '1 fila sin completar o a cero se ha dejado fuera.'
              : `${preview.skipped} filas sin completar o a cero se han dejado fuera.`}
          </p>
        )}
      </div>
      {offered.length > 0 && (
        <div>
          <SelectField
            label="Cuenta del archivo"
            value={accountId}
            onChange={(event) => setPicked(event.target.value ? Number(event.target.value) : '')}
          >
            <option value="">Ninguna</option>
            {offered.map((each) => (
              <option key={each.id} value={each.id}>
                {each.institution ? `${each.name} · ${each.institution}` : each.name}
              </option>
            ))}
          </SelectField>
          <p className="mt-1 text-sm text-ink-soft">
            {until
              ? `${until}. Los movimientos nuevos quedan en esta cuenta.`
              : 'Todos los movimientos del archivo quedan en la cuenta que elijas.'}
          </p>
        </div>
      )}
      <Panel>
        <ul aria-label="Movimientos del archivo">
          {rows.map((row, index) => (
            <ImportRow
              key={row.line}
              row={row}
              categories={categories.data ?? []}
              sources={incomeSources(sources.data)}
              onChange={(changes) => change(index, changes)}
            />
          ))}
        </ul>
      </Panel>
      <FormActions>
        <Button variant="quiet" onClick={onBack} disabled={save.isPending}>
          Elegir otro archivo
        </Button>
        <Button
          type="submit"
          disabled={save.isPending || accounts.isPending || chosen.length === 0}
        >
          {chosen.length === 1 ? 'Importar 1 movimiento' : `Importar ${chosen.length} movimientos`}
        </Button>
      </FormActions>
    </form>
  )
}

function ImportRow({
  row,
  categories,
  sources,
  onChange,
}: {
  row: Row
  categories: Category[]
  /** The income categories, offered to an income. */
  sources: Category[]
  onChange: (changes: Partial<Row>) => void
}) {
  const currency = useCurrency()
  const spending = row.kind === 'expense' || row.kind === 'refund'
  const offered = (row.kind === 'income' ? sources : spending ? categories : []).filter(
    (category) => !category.archived,
  )
  const categorized = offered.length > 0
  const notes = [
    row.duplicate && 'Posible duplicado',
    row.other_currency && `En ${row.currency}: revisa el importe`,
  ].filter(Boolean)

  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-2 border-line px-3 py-3 not-first:border-t">
      <div className="flex items-start gap-1">
        <label className="-my-2 -ml-1 flex size-10 shrink-0 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            aria-label={`Importar ${row.description}`}
            className="size-5 accent-(--accent)"
            checked={row.selected}
            onChange={(event) => onChange({ selected: event.target.checked })}
          />
        </label>
        <div className="min-w-0 flex-1">
          <p className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-medium">{row.description}</span>
            <span className="shrink-0">{movementAmount(row, currency)}</span>
          </p>
          <p className="text-sm text-ink-soft first-letter:uppercase">
            {formatShortDay(row.day)}
            {notes.length > 0 && (
              <span className="font-medium text-danger"> · {notes.join(' · ')}</span>
            )}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2 pl-9">
        <SelectField
          label="Tipo"
          value={row.kind}
          onChange={(event) => {
            const kind = event.target.value as Row['kind']
            // A category goes with its kind: spending keeps it, anything else starts without.
            const keeps = (kind === 'expense' || kind === 'refund') && spending
            onChange({ kind, category_id: keeps ? row.category_id : null })
          }}
        >
          {Object.entries(KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
        {categorized && (
          <SelectField
            label="Categoría"
            value={row.category_id ?? ''}
            onChange={(event) =>
              onChange({ category_id: event.target.value ? Number(event.target.value) : null })
            }
          >
            <option value="">Sin categoría</option>
            {offered.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </SelectField>
        )}
      </div>
    </li>
  )
}
