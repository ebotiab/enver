// The end of a guided workout: what was done, read at a glance (big numbers and icons), and one
// button that saves it, always in reach at the bottom. Everything has a value already, so saving
// without touching anything is right; effort, pain, the result and a note are there only for
// whoever wants them, folded away, and kept in the workout on the device like the rest. If saving
// fails the workout stays on the device, and the same button tries again without saving it twice.
import { ChevronDown, Clock, Dumbbell, ListChecks, Timer, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { $api, api, queryClient, type Routine, type Workout } from '../../api/client'
import { useProfile } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatSpan } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { TextAreaField } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { toast } from '../../ui/toast'
import {
  loggedSets,
  movedKg,
  underAMinute,
  workedMinutes,
  type FinishDetails,
  type GuidedSession,
} from './guided'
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
  /** A detail chosen: it goes into the workout kept on the device. */
  onDetails: (change: FinishDetails) => void
  onBack: () => void
  /** Saved or discarded: the workout is over. */
  onDone: () => void
}

export function GuidedFinish({
  routine,
  session,
  sets,
  done,
  total,
  onDetails,
  onBack,
  onDone,
}: Props) {
  const timeZone = useProfile().data?.timezone
  const create = $api.useMutation('post', '/api/workouts')
  const [checking, setChecking] = useState(false)
  const details = session.details ?? {}
  const status: Status = details.status ?? (done === total ? 'done' : 'adapted')
  // Open from the start when something was already chosen (a failed save, back from the workout).
  const [open, setOpen] = useState(
    details.effort != null || details.pain != null || Boolean(details.notes) || !!details.status,
  )
  const [discarding, setDiscarding] = useState(false)
  const ended = session.endedAt ?? session.startedAt
  const minutes = workedMinutes(session)
  const logged = loggedSets(sets)
  const kilos = Math.round(movedKg(logged))
  const busy = create.isPending || checking
  const startedAt = new Date(session.startedAt).toISOString()

  function saved() {
    toast('Entreno guardado')
    onDone()
  }

  /** Whether the server already has this workout: a save whose answer was lost got there. */
  async function alreadySaved(): Promise<boolean> {
    try {
      const { data } = await api.GET('/api/workouts', {
        params: { query: { start: session.day, end: session.day } },
      })
      return (data ?? []).some(
        (workout) =>
          workout.routine_id === routine.id &&
          workout.started_at != null &&
          Date.parse(workout.started_at) === session.startedAt,
      )
    } catch {
      // No answer either: saving again will say so.
      return false
    }
  }

  async function save() {
    if (create.isError) {
      setChecking(true)
      const there = await alreadySaved()
      setChecking(false)
      if (there) {
        void queryClient.invalidateQueries()
        return saved()
      }
    }
    create.mutate(
      {
        body: {
          routine_id: routine.id,
          title: routine.name,
          day: session.day,
          status,
          minutes,
          started_at: startedAt,
          ended_at: new Date(ended).toISOString(),
          effort: details.effort ?? null,
          pain: details.pain ?? null,
          notes: (details.notes ?? '').trim(),
          sets: logged,
        },
      },
      { onSuccess: saved },
    )
  }

  // With nothing ticked, saving is a second choice: the big button goes back to the workout.
  const empty = done === 0
  const saveButton = (
    <Button
      variant={empty ? 'outline' : 'primary'}
      className={cx(!empty && 'min-h-14 text-xl')}
      disabled={busy}
      onClick={() => void save()}
    >
      {create.isError ? 'Reintentar' : 'Guardar entreno'}
    </Button>
  )
  const backButton = (
    <Button
      variant={empty ? 'primary' : 'outline'}
      className={cx(empty && 'min-h-14 text-xl')}
      onClick={onBack}
    >
      Volver al entreno
    </Button>
  )

  return (
    <>
      <section className="grid content-start gap-4" aria-label="Resumen del entreno">
        <h2 className="font-display text-2xl font-semibold tracking-tight">Entreno terminado</h2>
        {/* An odd last figure takes the whole row: no gap is left. */}
        <dl className="grid grid-cols-2 gap-3 [&>*:last-child:nth-child(odd)]:col-span-2">
          <Figure
            icon={Timer}
            label="Duración"
            value={underAMinute(session) ? '<1 min' : `${minutes} min`}
          />
          <Figure
            icon={Clock}
            label="Horario"
            value={formatSpan(session.startedAt, ended, timeZone)}
          />
          <Figure icon={ListChecks} label="Series" value={`${done}/${total}`} />
          {kilos > 0 && <Figure icon={Dumbbell} label="Kilos movidos" value={formatKg(kilos)} />}
        </dl>

        <Button
          variant="quiet"
          aria-expanded={open}
          onClick={() => setOpen((shown) => !shown)}
          className="justify-self-start"
        >
          Añadir detalles
          <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} />
        </Button>
        {open && (
          <div className="grid gap-4 pb-2 text-base">
            <Scale
              label="Esfuerzo"
              from={1}
              to={10}
              value={details.effort ?? null}
              onChange={(effort) => onDetails({ effort })}
            />
            <Scale
              label="Dolor"
              from={0}
              to={10}
              value={details.pain ?? null}
              onChange={(pain) => onDetails({ pain })}
            />
            <Choice label="Resultado">
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <Option
                  key={value}
                  name="Resultado"
                  checked={status === value}
                  onClick={() => onDetails({ status: value as Status })}
                >
                  {label}
                </Option>
              ))}
            </Choice>
            <TextAreaField
              label="Nota"
              rows={2}
              value={details.notes ?? ''}
              onChange={(event) => onDetails({ notes: event.target.value })}
            />
          </div>
        )}
      </section>

      {/* Always in sight, at the bottom, like the workout's own buttons. */}
      <fieldset
        aria-label="Acciones"
        className="sticky bottom-0 -mx-4 grid gap-3 border-t border-line bg-paper px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {create.isError && (
          <p role="alert" className="text-base font-medium text-danger">
            No se ha guardado. Sigue en este dispositivo.
          </p>
        )}
        {empty ? backButton : saveButton}
        <div className="grid grid-cols-2 gap-3 text-base">
          {empty ? saveButton : backButton}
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
      </fieldset>
    </>
  )
}

/** The type size that fits a value in half a phone's width: longer values, smaller numbers. */
function sizeFor(value: string): string {
  if (value.length <= 7) return 'text-3xl'
  if (value.length <= 9) return 'text-2xl'
  return 'text-xl leading-9'
}

/** One number of the summary: an icon, the number in big and a word under it. */
function Figure({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <Panel className="grid gap-1 px-3 py-3">
      <Icon className="order-1 size-6 text-accent" aria-hidden />
      <dt className="order-3 text-sm text-ink-soft">{label}</dt>
      <dd
        className={cx(
          'order-2 font-display font-semibold tracking-tight tabular-nums whitespace-nowrap',
          sizeFor(value),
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
