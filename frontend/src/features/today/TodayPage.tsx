// Home: what today holds. The day line (events and meals in order), what to train, what is
// pending, the habits due today, and a glance at weight and the month's spending.
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { $api, type Task, type Today } from '../../api/client'
import { accent } from '../../app/areas'
import { useCurrency, useProfile } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatDayMonth, formatLongDay, today } from '../../lib/dates'
import { formatMoney, formatNumber } from '../../lib/money'
import { Meter } from '../../ui/Meter'
import { send, usePending } from '../../offline/outbox'
import { overlayToday } from '../../offline/overlay'
import { Empty, LoadError, Loading, Notice, PageHeader, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { Tick } from '../../ui/Tick'
import { unavailableNotice } from '../agenda/calendars'
import { TaskForm } from '../agenda/TaskForm'
import { DayLine } from './DayLine'
import { dayStops, routineOn, stopsBehind } from './stops'
import { Training } from './Training'

/** The current time as `HH:MM`, refreshed every half minute. */
function useClock(): string {
  const read = () => new Date().toTimeString().slice(0, 5)
  const [time, setTime] = useState(read)
  useEffect(() => {
    const timer = setInterval(() => setTime(read()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return time
}

function greeting(time: string, name: string): string {
  const hour = Number(time.slice(0, 2))
  const words =
    hour < 6
      ? 'Buenas noches'
      : hour < 13
        ? 'Buenos días'
        : hour < 21
          ? 'Buenas tardes'
          : 'Buenas noches'
  return name ? `${words}, ${name}` : words
}

export function TodayPage() {
  const date = today()
  const now = useClock()
  const query = $api.useQuery('get', '/api/today', { params: { query: { date } } })
  const routine = useProfile().data?.day_routine

  const pending = usePending()

  if (query.isPending) return <Loading />
  if (query.isLoadingError) return <LoadError retry={() => void query.refetch()} />
  // With the ticks that wait to be sent on top.
  const data = overlayToday(query.data, pending)
  const stops = dayStops(data.events, data.meals, routineOn(data.date, routine))
  const notice = unavailableNotice(data.unavailable_calendars)

  return (
    <>
      <PageHeader title={greeting(now, data.display_name)} subtitle={formatLongDay(date)} />
      <div className="grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div>
          <Section title="Tu día">
            {notice && <Notice className="mb-3">{notice}</Notice>}
            {stops.length > 0 ? (
              <DayLine stops={stops} behind={stopsBehind(stops, now)} now={now} />
            ) : (
              <Empty>
                Hoy no hay citas ni menú. Añade una cita con el botón Añadir o planifica la semana
                en Comida.
              </Empty>
            )}
          </Section>
          <Training data={data} />
        </div>
        <div className="mt-8 lg:mt-0">
          <Pending tasks={data.tasks} openCount={data.open_task_count} />
          <Habits data={data} />
          <Glance data={data} />
        </div>
      </div>
    </>
  )
}

// Pending tasks -------------------------------------------------------------------------------

function Pending({ tasks, openCount }: { tasks: Task[]; openCount: number }) {
  const [editing, setEditing] = useState<Task | null>(null)
  const date = today()
  const later = openCount - tasks.length

  return (
    <Section
      title="Pendiente"
      action={
        <Link to="/agenda?v=tareas" className="text-sm font-medium text-ink-soft hover:text-ink">
          {later > 0 ? `Y ${later} más` : 'Todas las tareas'}
        </Link>
      }
    >
      <div style={accent('agenda')}>
        {tasks.length === 0 ? (
          <Empty>Nada pendiente para hoy.</Empty>
        ) : (
          <Panel className="divide-y divide-line">
            {tasks.map((task) => (
              <div key={task.id} className="flex items-center gap-3 px-4 py-3">
                <Tick
                  checked={task.done}
                  label={task.title}
                  onChange={(checked) =>
                    // Only that it is done, never the rest of the task; through the outbox, so
                    // that without a connection it waits to be sent.
                    void send({ kind: 'task', taskId: task.id, done: checked }, task.title)
                  }
                />
                <button
                  type="button"
                  onClick={() => setEditing(task)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span className="block font-medium">{task.title}</span>
                  {task.due_on && task.due_on < date && (
                    <span className="block text-sm text-danger">
                      Era para el {formatDayMonth(task.due_on)}
                    </span>
                  )}
                </button>
              </div>
            ))}
          </Panel>
        )}
        <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Editar tarea">
          {editing && <TaskForm task={editing} onDone={() => setEditing(null)} />}
        </Sheet>
      </div>
    </Section>
  )
}

// Habits --------------------------------------------------------------------------------------

function Habits({ data }: { data: Today }) {
  if (data.habits.length === 0) return null
  const doneCount = data.habits.filter((habit) => habit.done).length

  return (
    <Section
      title="Hábitos"
      action={
        <span className="text-sm text-ink-soft">
          {doneCount} de {data.habits.length}
        </span>
      }
    >
      <Panel className="divide-y divide-line">
        {data.habits.map((habit) => (
          <div key={habit.id} className="flex items-center gap-3 px-4 py-2.5">
            <Tick
              checked={habit.done}
              label={habit.name}
              onChange={(checked) =>
                void send(
                  { kind: 'habit', habitId: habit.id, day: data.date, done: checked },
                  habit.name,
                )
              }
            />
            <span className={cx('min-w-0 flex-1', habit.done && 'text-ink-soft')}>
              {habit.name}
            </span>
            {habit.current_streak > 0 && (
              <span className="shrink-0 text-sm text-ink-faint">
                {habit.current_streak === 1 ? '1 día' : `${habit.current_streak} días`} seguidos
              </span>
            )}
          </div>
        ))}
      </Panel>
    </Section>
  )
}

// A glance at the slow numbers ----------------------------------------------------------------

function Glance({ data }: { data: Today }) {
  const currency = useCurrency()
  const { spending, weight } = data
  return (
    <Section title="De un vistazo">
      <Panel className="divide-y divide-line">
        <Link to="/dinero" style={accent('money')} className="block px-4 py-3 hover:bg-accent-soft">
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-ink-soft">Gastado este mes</span>
            <span className="font-display text-lg font-semibold">
              {formatMoney(spending.spent_cents, currency, true)}
            </span>
          </p>
          {spending.budget_cents != null && (
            <div className="mt-2">
              <Meter
                value={spending.spent_cents}
                max={spending.budget_cents}
                label="Gastado del presupuesto del mes"
              />
              <p className="mt-1 text-sm text-ink-soft">
                de {formatMoney(spending.budget_cents, currency, true)} previstos
              </p>
            </div>
          )}
        </Link>
        <Link
          to="/deporte?v=cuerpo"
          style={accent('training')}
          className="block px-4 py-3 hover:bg-accent-soft"
        >
          <p className="flex items-baseline justify-between gap-3">
            <span className="text-ink-soft">Peso</span>
            <span className="font-display text-lg font-semibold">
              {weight?.weight_kg != null ? `${formatNumber(weight.weight_kg, 1)} kg` : 'Sin medir'}
            </span>
          </p>
          {weight && (
            <p className="text-sm text-ink-soft">Medido el {formatDayMonth(weight.day)}</p>
          )}
        </Link>
      </Panel>
    </Section>
  )
}
