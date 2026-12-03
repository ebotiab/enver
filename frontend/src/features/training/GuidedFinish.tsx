// The end of a guided workout: what was done, read at a glance (big numbers and icons), and one
// button that saves it. Everything has a value already, so saving without touching anything is
// right; effort, pain, the result and a note are there only for whoever wants them, folded away.
// If saving fails the workout stays on the device, and the same button tries again.
import { ChevronDown, Clock, Dumbbell, ListChecks, Timer, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { $api, type Routine, type Workout } from '../../api/client'
import { useProfile } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatSpan } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { TextAreaField } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { loggedSets, movedKg, workedMinutes, type GuidedSession } from './guided'
import { STATUS_LABELS } from './labels'
import { formatKg, type ExerciseSets } from './progress'

type Status = Workout['status']

type Props = {
  routine: Routine
  session: GuidedSession
  /** The sets ticked, with what they showed. */
  sets: ExerciseSets[]
  done: number
  total: number
  onBack: () => void
  /** Saved or discarded: the workout is over. */
  onDone: () => void
}

export function GuidedFinish({ routine, session, sets, done, total, onBack, onDone }: Props) {
  const timeZone = useProfile().data?.timezone
  const create = $api.useMutation('post', '/api/workouts')
  const [details, setDetails] = useState(false)
  const [status, setStatus] = useState<Status>(done === total ? 'done' : 'adapted')
  const [effort, setEffort] = useState<number | null>(null)
  const [pain, setPain] = useState<number | null>(null)
  const [notes, setNotes] = useState('')
  const [discarding, setDiscarding] = useState(false)
  const ended = session.endedAt ?? session.startedAt
  const minutes = workedMinutes(session)
  const logged = loggedSets(sets)
  const kilos = movedKg(logged)

  function save() {
    create.mutate(
      {
        body: {
          routine_id: routine.id,
          title: routine.name,
          day: session.day,
          status,
          minutes,
          started_at: new Date(session.startedAt).toISOString(),
          ended_at: new Date(ended).toISOString(),
          effort,
          pain,
          notes: notes.trim(),
          sets: logged,
        },
      },
      { onSuccess: onDone },
    )
  }

  return (
    <section className="grid content-start gap-4" aria-label="Resumen del entreno">
      <h2 className="font-display text-2xl font-semibold tracking-tight">Entreno terminado</h2>
      <dl className="grid grid-cols-2 gap-3">
        <Figure icon={Timer} label="Duración" value={`${minutes} min`} />
        <Figure
          icon={Clock}
          label="Horario"
          value={formatSpan(session.startedAt, ended, timeZone)}
          small
        />
        <Figure icon={ListChecks} label="Series" value={`${done}/${total}`} />
        {kilos > 0 && <Figure icon={Dumbbell} label="Kilos movidos" value={formatKg(kilos)} />}
      </dl>

      {create.isError && (
        <p role="alert" className="font-medium text-danger">
          No se ha guardado. Sigue en este móvil.
        </p>
      )}
      <Button className="min-h-14 text-xl" disabled={create.isPending} onClick={save}>
        {create.isError ? 'Reintentar' : 'Guardar entreno'}
      </Button>

      <Button
        variant="quiet"
        aria-expanded={details}
        onClick={() => setDetails((open) => !open)}
        className="justify-self-start"
      >
        Añadir detalles
        <ChevronDown className={cx('size-4 transition-transform', details && 'rotate-180')} />
      </Button>
      {details && (
        <div className="grid gap-4 text-base">
          <Choice label="Resultado">
            {Object.entries(STATUS_LABELS).map(([value, label]) => (
              <Option
                key={value}
                name="Resultado"
                checked={status === value}
                onClick={() => setStatus(value as Status)}
              >
                {label}
              </Option>
            ))}
          </Choice>
          <Scale label="Esfuerzo" from={1} to={10} value={effort} onChange={setEffort} />
          <Scale label="Dolor" from={0} to={10} value={pain} onChange={setPain} />
          <TextAreaField
            label="Nota"
            rows={2}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 border-t border-line pt-4 text-base">
        <Button variant="outline" onClick={onBack}>
          Volver al entreno
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            if (!discarding) return setDiscarding(true)
            onDone()
          }}
        >
          {discarding ? 'Sí, descartar' : 'Descartar'}
        </Button>
      </div>
    </section>
  )
}

/** One number of the summary: an icon, the number in big and a word under it. */
function Figure({
  icon: Icon,
  label,
  value,
  small = false,
}: {
  icon: LucideIcon
  label: string
  value: string
  /** For a longer value (a span of hours), so that it fits its half of a phone. */
  small?: boolean
}) {
  return (
    <Panel className="grid gap-1 px-3 py-3">
      <Icon className="order-1 size-6 text-accent" aria-hidden />
      <dt className="order-3 text-sm text-ink-soft">{label}</dt>
      <dd
        className={cx(
          'order-2 font-display font-semibold tracking-tight tabular-nums whitespace-nowrap',
          small ? 'text-xl leading-9' : 'text-3xl',
        )}
      >
        {value}
      </dd>
    </Panel>
  )
}

/** A row of options to tap, one chosen. */
function Choice({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium text-ink-soft">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  )
}

/** One option: a radio button drawn as a button, so that it is big enough to tap. */
function Option({
  name,
  checked,
  onClick,
  children,
  className,
}: {
  name: string
  checked: boolean
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <label
      className={cx(
        'relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-xl border px-3 font-medium tabular-nums transition-colors has-focus-visible:outline-2 has-focus-visible:outline-accent',
        checked ? 'border-accent bg-accent text-on-accent' : 'border-line hover:border-accent',
        className,
      )}
    >
      <input
        type="radio"
        name={name}
        // Invisible over the whole box: the box is what is tapped.
        className="absolute inset-0 m-0 cursor-pointer opacity-0"
        checked={checked}
        // A click, not a change: tapping the chosen one again must reach the scale too.
        onClick={onClick}
        onChange={() => undefined}
      />
      {children}
    </label>
  )
}

/** A scale from `from` to `to` to tap; tapping the chosen number again leaves it empty. */
function Scale({
  label,
  from,
  to,
  value,
  onChange,
}: {
  label: string
  from: number
  to: number
  value: number | null
  onChange: (value: number | null) => void
}) {
  const numbers = Array.from({ length: to - from + 1 }, (_, place) => from + place)
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-ink-soft">{label}</legend>
      <div className="grid grid-cols-6 gap-2">
        {numbers.map((number) => (
          <Option
            key={number}
            name={label}
            checked={value === number}
            onClick={() => onChange(value === number ? null : number)}
            className="px-0"
          >
            {number}
          </Option>
        ))}
      </div>
    </fieldset>
  )
}
