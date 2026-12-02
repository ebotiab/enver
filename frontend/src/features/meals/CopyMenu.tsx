// Copying a menu into a week: the days to copy, and a question before replacing what is planned.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'

import { $api, type Meal } from '../../api/client'
import { addDays, formatWeek } from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { CheckField, FormActions } from '../../ui/Field'
import { LoadError, Loading } from '../../ui/Page'
import {
  clashingDays,
  copyFailed,
  finish,
  copiedCount,
  countByWeekday,
  daysPhrase,
  placed,
  WEEKDAY_NAMES,
  WEEKDAYS,
  type Placed,
} from './copying'

type FormProps = {
  /** What would be copied; undefined while it loads. */
  source: readonly Placed[] | undefined
  /** What the destination week already has; undefined while it loads. */
  target: readonly Placed[] | undefined
  submitLabel: string
  busy: boolean
  /** Why nothing can be copied now (the same week as the destination). */
  blocked?: string
  onCopy: (days: number[], replace: boolean) => void
  /** Above the days: where the copy comes from or goes to. */
  children?: ReactNode
}

/** The days to copy and the copy itself, asking first when it would replace planned meals. */
export function CopyForm({
  source,
  target,
  submitLabel,
  busy,
  blocked,
  onCopy,
  children,
}: FormProps) {
  const [days, setDays] = useState<number[]>([...WEEKDAYS])
  // The days the copy would overwrite, while asking whether to.
  const [asking, setAsking] = useState<number[] | null>(null)

  const ready = source !== undefined && target !== undefined
  const counts = source ? countByWeekday(source) : []
  const count = source ? copiedCount(source, days) : 0
  const note = blocked ?? (count === 0 ? 'No hay comidas que copiar en esos días.' : null)

  function toggle(weekday: number, on: boolean) {
    setAsking(null)
    setDays((chosen) =>
      on ? [...chosen, weekday].toSorted((a, b) => a - b) : chosen.filter((day) => day !== weekday),
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!source || !target) return
    const clashes = clashingDays(source, target, days)
    if (clashes.length > 0) setAsking(clashes)
    else onCopy(days, false)
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      {children}
      {!ready ? (
        <Loading />
      ) : (
        <fieldset className="grid gap-1">
          <legend className="mb-1 text-sm font-medium text-ink-soft">Días</legend>
          {WEEKDAYS.map((weekday) => (
            <CheckField
              key={weekday}
              label={WEEKDAY_NAMES[weekday]}
              hint={mealsHint(counts[weekday] ?? 0)}
              checked={days.includes(weekday)}
              onChange={(event) => toggle(weekday, event.target.checked)}
            />
          ))}
        </fieldset>
      )}
      {asking ? (
        <div className="grid gap-3 rounded-xl bg-accent-soft p-3">
          <p role="alert">
            {capitalize(daysPhrase(asking))} ya {asking.length === 1 ? 'tiene' : 'tienen'} comidas
            planificadas: las que coinciden se sustituirán.
          </p>
          <FormActions>
            <Button variant="outline" disabled={busy} onClick={() => setAsking(null)}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => onCopy(days, true)}>
              Sobrescribir
            </Button>
          </FormActions>
        </div>
      ) : (
        <FormActions>
          {ready && note && <p className="mr-auto text-sm text-ink-soft">{note}</p>}
          <Button type="submit" disabled={!ready || busy || count === 0 || blocked !== undefined}>
            {submitLabel}
          </Button>
        </FormActions>
      )}
    </form>
  )
}

function mealsHint(count: number): string {
  if (count === 0) return 'Nada planificado'
  return count === 1 ? '1 comida' : `${count} comidas`
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function weekQuery(monday: string) {
  return { params: { query: { start: monday, end: addDays(monday, 6) } } }
}

/** Copies into the week shown the chosen days of another, two weeks back unless chosen. */
export function CopyFromWeek({
  monday,
  meals,
  onDone,
}: {
  monday: string
  /** The meals of the week shown. */
  meals: readonly Meal[] | undefined
  onDone: () => void
}) {
  const [from, setFrom] = useState(addDays(monday, -14))
  const source = $api.useQuery('get', '/api/meals', weekQuery(from))
  const copy = $api.useMutation('post', '/api/meals/copy')

  if (source.isLoadingError) return <LoadError retry={() => void source.refetch()} />
  return (
    <CopyForm
      // Another origin is another copy: a question asked about the last one does not hold.
      key={from}
      source={source.data && placed(source.data)}
      target={meals && placed(meals)}
      submitLabel="Copiar"
      busy={copy.isPending}
      blocked={from === monday ? 'Es la semana que estás viendo: elige otra.' : undefined}
      onCopy={(days, replace) =>
        copy.mutate(
          { body: { from_week: from, to_week: monday, days, replace } },
          { onSuccess: (result) => finish(result.copied, onDone), onError: copyFailed },
        )
      }
    >
      <div className="grid gap-1.5">
        <p className="text-sm font-medium text-ink-soft">Semana de origen</p>
        <div className="flex items-center gap-1">
          <IconButton label="Una semana antes" onClick={() => setFrom(addDays(from, -7))}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <p className="min-w-0 flex-1 text-center font-medium" aria-live="polite">
            {formatWeek(from)}
          </p>
          <IconButton label="Una semana después" onClick={() => setFrom(addDays(from, 7))}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
        </div>
      </div>
    </CopyForm>
  )
}

/** Copies the chosen days of the week shown into the next one. */
export function CopyToNextWeek({
  monday,
  meals,
  onDone,
}: {
  monday: string
  meals: readonly Meal[] | undefined
  onDone: () => void
}) {
  const next = addDays(monday, 7)
  const target = $api.useQuery('get', '/api/meals', weekQuery(next))
  const copy = $api.useMutation('post', '/api/meals/copy')

  if (target.isLoadingError) return <LoadError retry={() => void target.refetch()} />
  return (
    <CopyForm
      source={meals && placed(meals)}
      target={target.data && placed(target.data)}
      submitLabel="Copiar"
      busy={copy.isPending}
      onCopy={(days, replace) =>
        copy.mutate(
          { body: { from_week: monday, to_week: next, days, replace } },
          { onSuccess: (result) => finish(result.copied, onDone), onError: copyFailed },
        )
      }
    >
      <p className="text-ink-soft">A la {formatWeek(next).toLowerCase()}.</p>
    </CopyForm>
  )
}
