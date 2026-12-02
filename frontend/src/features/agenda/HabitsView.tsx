// The habits tab: each habit with its streaks and its last weeks, in an order the person sets,
// and the archived ones, which can be brought back with their history.
import { ArrowDown, ArrowUp, Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Habit } from '../../api/client'
import { cx } from '../../lib/cx'
import { today } from '../../lib/dates'
import { moved } from '../../lib/list'
import { WEEKDAYS, weekdaysLabel } from '../../lib/weekdays'
import { usePending } from '../../offline/outbox'
import { overlayChecks } from '../../offline/overlay'
import { Button, IconButton } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { HabitForm } from './HabitForm'
import {
  dayMark,
  dayMarkLabel,
  HISTORY_WEEKS,
  historyWeeks,
  streakLabel,
  ticksByHabit,
  type DayMark,
} from './habits'

export function HabitsView() {
  const date = today()
  const weeks = historyWeeks(date)
  const start = weeks[0]?.[0] ?? date
  const habits = $api.useQuery('get', '/api/habits')
  const checks = $api.useQuery('get', '/api/habits/checks', {
    params: { query: { start, end: date } },
  })
  const order = $api.useMutation('put', '/api/habits/order')
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)
  const pending = usePending()

  if (habits.isPending) return <Loading />
  if (habits.isLoadingError) return <LoadError retry={() => void habits.refetch()} />

  const list = habits.data
  // Until the ticks arrive, no grid: drawing it empty would show every due day as missed.
  // With the ticks made in Hoy that wait to be sent.
  const ticks = checks.data ? ticksByHabit(overlayChecks(checks.data, pending)) : null

  function move(index: number, by: number) {
    order.mutate({ body: { ids: moved(list, index, by).map((habit) => habit.id) } })
  }

  return (
    <>
      <p className="mb-4 max-w-prose text-ink-soft">
        Lo que quieres hacer cada día, o algunos días de la semana. Aparecen en Hoy los días que
        tocan, para marcarlos.
      </p>
      {list.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Añadir un hábito</Button>}>
          Todavía no tienes hábitos.
        </Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {list.map((habit, index) => (
              <div key={habit.id} className="px-4 py-3">
                <div className="flex items-start gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(habit)}
                    className="-mx-2 min-h-10 min-w-0 flex-1 rounded-lg px-2 py-1 text-left hover:bg-accent-soft"
                  >
                    <span className="block font-medium">{habit.name}</span>
                    <span className="block text-sm text-ink-soft">
                      {streakLabel(habit)}
                      {habit.weekdays.length < 7 && ` · ${weekdaysLabel(habit.weekdays)}`}
                    </span>
                  </button>
                  <IconButton
                    label={`Subir ${habit.name}`}
                    disabled={index === 0 || order.isPending}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="size-5" aria-hidden />
                  </IconButton>
                  <IconButton
                    label={`Bajar ${habit.name}`}
                    disabled={index === list.length - 1 || order.isPending}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="size-5" aria-hidden />
                  </IconButton>
                </div>
                {ticks && (
                  <History
                    habit={habit}
                    weeks={weeks}
                    today={date}
                    ticked={ticks.get(habit.id) ?? new Set()}
                  />
                )}
              </div>
            ))}
          </Panel>
          {checks.isLoadingError ? (
            <div className="mt-3">
              <LoadError retry={() => void checks.refetch()} />
            </div>
          ) : (
            ticks && <Legend />
          )}
          <Button className="mt-4" onClick={() => setEditing('new')}>
            <Plus className="size-5" aria-hidden />
            Añadir un hábito
          </Button>
        </>
      )}
      <Archived position={list.length} />
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nuevo hábito' : 'Editar hábito'}
      >
        {editing && (
          <HabitForm
            habit={editing === 'new' ? undefined : editing}
            position={list.length}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}

const MARK_CLASS: Record<DayMark, string> = {
  done: 'bg-accent',
  missed: 'bg-line',
  today: 'border-2 border-accent',
  off: 'border border-dashed border-line',
  none: '',
  future: '',
}

/** The last weeks of a habit, from the one it started in: one column per week, Monday on top. */
function History({
  habit,
  weeks,
  today,
  ticked,
}: {
  habit: Habit
  weeks: string[][]
  today: string
  ticked: ReadonlySet<string>
}) {
  return (
    <figure className="mt-2 flex gap-1">
      <figcaption className="sr-only">
        Últimas {HISTORY_WEEKS} semanas de {habit.name}
      </figcaption>
      <div aria-hidden className="grid grid-rows-7 gap-1 pr-0.5">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday.value} className="size-3.5 text-[10px] leading-3.5 text-ink-faint">
            {weekday.short}
          </span>
        ))}
      </div>
      {weeks
        .filter((week) => (week.at(-1) ?? '') >= habit.since)
        .map((week) => (
          <div key={week[0]} className="grid grid-rows-7 gap-1">
            {week.map((day) => {
              const mark = dayMark(habit, day, today, ticked.has(day))
              const visible = mark !== 'future' && mark !== 'none'
              return (
                <span
                  key={day}
                  role={visible ? 'img' : undefined}
                  aria-hidden={!visible}
                  aria-label={visible ? dayMarkLabel(day, mark) : undefined}
                  title={visible ? dayMarkLabel(day, mark) : undefined}
                  className={cx('size-3.5 rounded-sm', MARK_CLASS[mark])}
                />
              )
            })}
          </div>
        ))}
    </figure>
  )
}

function Legend() {
  const items: { mark: DayMark; label: string }[] = [
    { mark: 'done', label: 'Hecho' },
    { mark: 'missed', label: 'Sin hacer' },
    { mark: 'off', label: 'No toca' },
  ]
  return (
    <ul aria-hidden className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
      {items.map((item) => (
        <li key={item.mark} className="flex items-center gap-1.5">
          <span className={cx('size-3.5 rounded-sm', MARK_CLASS[item.mark])} />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** The archived habits, each one a tap away from coming back after the others. */
function Archived({ position }: { position: number }) {
  const archived = $api.useQuery('get', '/api/habits', { params: { query: { archived: true } } })
  const update = $api.useMutation('put', '/api/habits/{habit_id}')
  if (!archived.data || archived.data.length === 0) return null

  return (
    <Section title="Archivados" className="mt-8">
      <p className="mb-3 max-w-prose text-sm text-ink-soft">
        No aparecen en Hoy y conservan su historial.
      </p>
      <Panel className="divide-y divide-line">
        {archived.data.map((habit) => (
          <div key={habit.id} className="flex items-center gap-3 px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block text-ink-soft">{habit.name}</span>
              <span className="block text-sm text-ink-faint">{streakLabel(habit)}</span>
            </span>
            <Button
              variant="outline"
              aria-label={`Recuperar ${habit.name}`}
              disabled={update.isPending}
              onClick={() =>
                update.mutate({
                  params: { path: { habit_id: habit.id } },
                  body: { name: habit.name, position, archived: false },
                })
              }
            >
              Recuperar
            </Button>
          </div>
        ))}
      </Panel>
    </Section>
  )
}
