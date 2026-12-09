// The end of a guided workout: what was done, read at a glance (big numbers and icons), and one
// button that saves it, always in reach at the bottom. Everything has a value already, so saving
// without touching anything is right; effort, pain, the result and a note are there only for
// whoever wants them, folded away, and kept in the workout on the device like the rest. If saving
// fails the workout stays on the device, and the same button tries again without saving it twice:
// every attempt carries the workout's key, and the server keeps one workout per key. A save with no
// answer gives up after SAVE_SECONDS; one the server refuses says so instead of offering a retry.
import { ChevronDown, Clock, Dumbbell, ListChecks, Timer } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { api, queryClient, type Routine, type Workout } from '../../api/client'
import { useProfile } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatDuration, formatSpan, UNDER_A_MINUTE } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { TextAreaField } from '../../ui/Field'
import { Figure } from '../../ui/Figure'
import { toast } from '../../ui/toast'
import {
  loggedSets,
  movedKg,
  underAMinute,
  workedMinutes,
  newSaveKey,
  type FinishDetails,
  type GuidedSession,
} from './guided'
import { STATUS_LABELS } from './labels'
import { formatKg, type ExerciseSets } from './progress'

type Status = Workout['status']

/**
 * How long a save waits for an answer before it counts as failed. A save is a few kilobytes: on
 * one bar of coverage, with the server waking up (a cold function and database, a few seconds
 * each), it gets there well within this; longer than this, the person is better off with the
 * notice and the retry, which carries the same key and cannot make a second workout.
 */
export const SAVE_SECONDS = 20

/**
 * A refusal of what was sent, that sending the same again will not change. Anything else (a 404
 * of a copy deleted meanwhile, a 5xx, no answer) may go through on a retry.
 */
function refused(status: number): boolean {
  return status === 400 || status === 422
}

type Props = {
  routine: Routine
  session: GuidedSession
  /** The sets ticked, with what they showed. */
  sets: ExerciseSets[]
  done: number
  total: number
  /** A detail chosen: it goes into the workout kept on the device. */
  onDetails: (change: FinishDetails) => void
  /** A save is about to be sent, with this key: the workout on the device remembers both. */
  onTried: (saveKey: string) => void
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
  onTried,
  onBack,
  onDone,
}: Props) {
  const timeZone = useProfile().data?.timezone
  // Not a mutation of the shared cache: a failure here is said once, by the summary itself.
  const [saving, setSaving] = useState<'idle' | 'saving' | 'failed' | 'refused'>('idle')
  const details = session.details ?? {}
  const status: Status = details.status ?? (done === total ? 'done' : 'adapted')
  // Open from the start when something was already chosen (a failed save, back from the workout).
  const [open, setOpen] = useState(
    details.effort != null || details.pain != null || Boolean(details.notes) || !!details.status,
  )
  const detailsRef = useRef<HTMLDivElement>(null)
  // Only a tap on "Añadir detalles" brings them into view: opened from the start, the summary
  // stays at its top, with the title and the figures.
  const scrollToDetails = useRef(false)
  // The save on its way, if any: leaving the summary lets it go, so a late answer changes nothing.
  const attempt = useRef<AbortController | null>(null)
  useEffect(() => () => attempt.current?.abort(), [])
  // The summary opens at its top, wherever the workout's screen was scrolled to.
  const sectionRef = useRef<HTMLElement>(null)
  useEffect(() => {
    sectionRef.current?.scrollIntoView({ block: 'start' })
  }, [])
  const [discarding, setDiscarding] = useState(false)
  const ended = session.endedAt ?? session.startedAt
  const minutes = workedMinutes(session)
  const logged = loggedSets(sets)
  const kilos = Math.round(movedKg(logged))
  const busy = saving === 'saving'
  const failed = saving === 'failed'

  // Opened, the details come into view instead of staying under the fixed buttons.
  useEffect(() => {
    if (!open || !scrollToDetails.current) return
    scrollToDetails.current = false
    detailsRef.current?.scrollIntoView({ block: 'start' })
  }, [open])

  /**
   * The copy of this workout the server already has, if a save sent before got there with its
   * answer lost on the way. Throws when the server does not answer: then nothing is sent, since
   * it cannot be told whether that would make a second one.
   */
  async function savedBefore(key: string, signal: AbortSignal): Promise<Workout | null> {
    const { data, error } = await api.GET('/api/workouts', {
      params: { query: { start: session.day, end: session.day } },
      signal,
    })
    if (error || !data) throw new Error('No answer')
    return (
      data.find(
        (workout) =>
          workout.client_key === key ||
          // A save sent before sessions had a key.
          (workout.routine_id === routine.id &&
            workout.started_at != null &&
            Date.parse(workout.started_at) === session.startedAt),
      ) ?? null
    )
  }

  async function save() {
    setSaving('saving')
    const key = session.saveKey ?? newSaveKey()
    const body = {
      routine_id: routine.id,
      title: routine.name,
      day: session.day,
      status,
      minutes,
      started_at: new Date(session.startedAt).toISOString(),
      ended_at: new Date(ended).toISOString(),
      effort: details.effort ?? null,
      pain: details.pain ?? null,
      notes: (details.notes ?? '').trim(),
      sets: logged,
      client_key: key,
    }
    const controller = new AbortController()
    attempt.current = controller
    const timer = window.setTimeout(() => controller.abort(), SAVE_SECONDS * 1000)
    const { signal } = controller
    try {
      // Once a save has been sent, look first: what is on screen now replaces what got there.
      const before = session.saveTried ? await savedBefore(key, signal) : null
      if (!session.saveTried || !session.saveKey) onTried(key)
      const put = (id: number) =>
        api.PUT('/api/workouts/{workout_id}', {
          params: { path: { workout_id: id } },
          body,
          signal,
        })
      const sent = before ? await put(before.id) : await api.POST('/api/workouts', { body, signal })
      // 200 to a POST: a save sent before got there after the look, and comes back as it was
      // sent then. What is on screen now replaces it, as when the look finds it.
      const { error, response } =
        !before && sent.data && sent.response.status === 200 ? await put(sent.data.id) : sent
      if (error && refused(response.status)) {
        setOpen(true)
        return setSaving('refused')
      }
      if (error) throw new Error('Refused')
    } catch {
      return setSaving('failed')
    } finally {
      window.clearTimeout(timer)
      if (attempt.current === controller) attempt.current = null
    }
    void queryClient.invalidateQueries()
    toast('Entreno guardado')
    onDone()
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
      {busy ? 'Guardando…' : failed ? 'Reintentar' : 'Guardar entreno'}
    </Button>
  )
  const backButton = (
    <Button
      variant={empty ? 'primary' : 'outline'}
      className={cx(empty && 'min-h-14 text-xl')}
      disabled={busy}
      onClick={onBack}
    >
      Volver al entreno
    </Button>
  )

  return (
    <>
      <section
        ref={sectionRef}
        className="grid scroll-mt-3 content-start gap-3"
        aria-label="Resumen del entreno"
      >
        <h2 className="font-display text-xl font-semibold tracking-tight">
          {empty ? 'Sin series marcadas' : 'Entreno terminado'}
        </h2>
        {/* An odd last figure takes the whole row: no gap is left. */}
        <dl className="grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
          <Figure
            icon={Timer}
            label="Duración"
            value={underAMinute(session) ? UNDER_A_MINUTE : formatDuration(minutes)}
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
          onClick={() => {
            scrollToDetails.current = !open
            setOpen(!open)
          }}
          className="justify-self-start"
        >
          Añadir detalles
          <ChevronDown className={cx('size-4 transition-transform', open && 'rotate-180')} />
        </Button>
        {open && (
          <div ref={detailsRef} className="grid scroll-mt-3 gap-4 pb-2 text-base">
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
        className="sticky bottom-0 -mx-4 grid gap-2 border-t border-line bg-paper px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      >
        {(failed || saving === 'refused') && (
          <p role="alert" className="text-sm leading-tight font-medium text-danger">
            {failed
              ? 'No se ha guardado. Sigue en este dispositivo.'
              : 'No se puede guardar así. Revisa los detalles.'}
          </p>
        )}
        {empty ? backButton : saveButton}
        <div className="grid grid-cols-2 gap-2 text-base">
          {empty ? saveButton : backButton}
          <Button
            variant="danger"
            disabled={busy}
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
