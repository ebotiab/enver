// Agenda: the week (events and the tasks due each day), the month, every task, and the daily
// habits.
import { ChevronLeft, ChevronRight, Plus, Repeat } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { $api, type Event, type Habit, type Task } from '../../api/client'
import { cx } from '../../lib/cx'
import {
  addDays,
  formatDayMonth,
  formatRelativeDay,
  formatTime,
  formatWeek,
  formatWeekday,
  mondayOf,
  today,
  weekDays,
} from '../../lib/dates'
import { Button, IconButton } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextField } from '../../ui/Field'
import { Empty, LoadError, Loading, PageHeader, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { Tabs } from '../../ui/Tabs'
import { Tick } from '../../ui/Tick'
import { useView } from '../../ui/useView'
import { eventKey, isOn } from './days'
import { EventForm } from './EventForm'
import { GoToDate } from './GoToDate'
import { MonthView } from './MonthView'
import { repeatLabel } from './repeat'
import { TaskForm } from './TaskForm'
import { useDay, type AgendaDay } from './useDay'

const VIEWS = ['semana', 'mes', 'tareas', 'habitos'] as const
const VIEW_OPTIONS = [
  { value: 'semana', label: 'Semana' },
  { value: 'mes', label: 'Mes' },
  { value: 'tareas', label: 'Tareas' },
  { value: 'habitos', label: 'Hábitos' },
] as const

export function AgendaPage() {
  const [view, setView] = useView(VIEWS)
  const day = useDay()
  const dated = view === 'semana' || view === 'mes'
  return (
    <>
      <PageHeader title="Agenda">
        {dated && <GoToDate day={day.day} onGo={day.goToDay} />}
      </PageHeader>
      <Tabs label="Vistas de la agenda" value={view} onChange={setView} options={VIEW_OPTIONS} />
      <div className="pt-5">
        {view === 'semana' && <Week {...day} />}
        {view === 'mes' && <MonthView {...day} />}
        {view === 'tareas' && <Tasks />}
        {view === 'habitos' && <Habits />}
      </div>
    </>
  )
}

/** Tick a task done or not; the rest of the task stays as it is. */
function useToggleTask() {
  const update = $api.useMutation('put', '/api/tasks/{task_id}')
  return (task: Task, done: boolean) =>
    update.mutate({ params: { path: { task_id: task.id } }, body: { ...task, done } })
}

// Week ----------------------------------------------------------------------------------------

type Editing = { kind: 'event'; event?: Event; day: string } | { kind: 'task'; task: Task } | null

function Week({ day: selected, chosen, setDay }: AgendaDay) {
  const date = today()
  const monday = mondayOf(selected)
  const [editing, setEditing] = useState<Editing>(null)
  // A day chosen on the month or with a jump is marked, and brought into view on a phone.
  const marked = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (chosen) marked.current?.scrollIntoView({ block: 'nearest' })
  }, [chosen, selected])
  const sunday = addDays(monday, 6)
  const events = $api.useQuery('get', '/api/events', {
    params: { query: { start: monday, end: sunday } },
  })
  const tasks = $api.useQuery('get', '/api/tasks')
  const toggle = useToggleTask()

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center">
          <IconButton label="Semana anterior" onClick={() => setDay(addDays(selected, -7))}>
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <IconButton label="Semana siguiente" onClick={() => setDay(addDays(selected, 7))}>
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
          <h2 className="ml-1 text-lg font-semibold tracking-tight">{formatWeek(monday)}</h2>
        </div>
        {monday !== mondayOf(date) && (
          <Button variant="outline" size="sm" onClick={() => setDay(date)}>
            Esta semana
          </Button>
        )}
      </div>

      {events.isPending || tasks.isPending ? (
        <Loading />
      ) : events.isError || tasks.isError ? (
        <LoadError retry={() => void events.refetch()} />
      ) : (
        <Panel className="divide-y divide-line">
          {weekDays(monday).map((day) => {
            const dayEvents = events.data.filter((event) => isOn(event, day))
            const dayTasks = tasks.data.filter((task) => task.due_on === day)
            const isToday = day === date
            const isMarked = chosen && day === selected
            return (
              <div
                key={day}
                ref={isMarked ? marked : undefined}
                aria-current={isMarked ? 'true' : undefined}
                className={cx(
                  'grid scroll-mt-4 scroll-mb-28 grid-cols-[4.5rem_minmax(0,1fr)_auto] gap-x-3 px-4 py-3',
                  isMarked &&
                    'ring-2 ring-accent ring-inset first:rounded-t-2xl last:rounded-b-2xl',
                )}
              >
                <p className={cx('pt-1', day < date && 'text-ink-faint')}>
                  <span
                    className={cx('block font-display font-semibold', isToday && 'text-accent')}
                  >
                    {isToday ? 'Hoy' : formatWeekday(day).slice(0, 3)}
                  </span>
                  <span className="block text-sm text-ink-soft">{formatDayMonth(day)}</span>
                </p>
                <ul className="grid content-start gap-1.5">
                  {dayEvents.map((event) => (
                    <li key={eventKey(event)}>
                      <button
                        type="button"
                        onClick={() => setEditing({ kind: 'event', event, day })}
                        className="w-full rounded-lg border-l-[3px] border-accent bg-accent-soft px-3 py-1.5 text-left"
                      >
                        <span className="block font-medium">{event.title}</span>
                        <span className="block text-sm text-ink-soft">
                          {eventWhen(event)}
                          {event.location && `, ${event.location}`}
                        </span>
                      </button>
                    </li>
                  ))}
                  {dayTasks.map((task) => (
                    <li key={task.id} className="flex items-center gap-2.5 px-1 py-1">
                      <Tick
                        checked={task.done}
                        label={task.title}
                        onChange={(checked) => toggle(task, checked)}
                      />
                      <button
                        type="button"
                        onClick={() => setEditing({ kind: 'task', task })}
                        className="min-w-0 flex-1 text-left"
                      >
                        {task.title}
                      </button>
                    </li>
                  ))}
                  {dayEvents.length === 0 && dayTasks.length === 0 && (
                    <li className="py-1.5 text-ink-faint">Libre</li>
                  )}
                </ul>
                <IconButton
                  label={`Añadir a ${formatWeekday(day).toLowerCase()}`}
                  onClick={() => setEditing({ kind: 'event', day })}
                >
                  <Plus className="size-5" aria-hidden />
                </IconButton>
              </div>
            )
          })}
        </Panel>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={
          editing?.kind === 'task' ? 'Editar tarea' : editing?.event ? 'Editar cita' : 'Nueva cita'
        }
      >
        {editing?.kind === 'event' && (
          <EventForm event={editing.event} day={editing.day} onDone={() => setEditing(null)} />
        )}
        {editing?.kind === 'task' && (
          <TaskForm task={editing.task} onDone={() => setEditing(null)} />
        )}
      </Sheet>
    </>
  )
}

function eventWhen(event: Event): string {
  if (!event.start_time) {
    return event.ends_on
      ? `Del ${formatDayMonth(event.starts_on)} al ${formatDayMonth(event.ends_on)}`
      : 'Todo el día'
  }
  const start = formatTime(event.start_time)
  return event.end_time ? `${start} a ${formatTime(event.end_time)}` : start
}

// Tasks ---------------------------------------------------------------------------------------

function Tasks() {
  const date = today()
  const open = $api.useQuery('get', '/api/tasks')
  const [showDone, setShowDone] = useState(false)
  const done = $api.useQuery(
    'get',
    '/api/tasks',
    { params: { query: { state: 'done' } } },
    { enabled: showDone },
  )
  const [editing, setEditing] = useState<Task | null>(null)

  if (open.isPending) return <Loading />
  if (open.isError) return <LoadError retry={() => void open.refetch()} />
  const groups = [
    { title: 'Atrasadas', tasks: open.data.filter((task) => task.due_on && task.due_on < date) },
    { title: 'Hoy', tasks: open.data.filter((task) => task.due_on === date) },
    { title: 'Próximas', tasks: open.data.filter((task) => task.due_on && task.due_on > date) },
    { title: 'Sin fecha', tasks: open.data.filter((task) => !task.due_on) },
  ].filter((group) => group.tasks.length > 0)

  return (
    <>
      <NewTask />
      {groups.length === 0 && <Empty>No hay tareas pendientes.</Empty>}
      {groups.map((group) => (
        <Section key={group.title} title={group.title}>
          <TaskList tasks={group.tasks} onEdit={setEditing} />
        </Section>
      ))}
      <div className="mt-8">
        {showDone ? (
          <Section title="Hechas">
            {done.data && done.data.length > 0 ? (
              <TaskList tasks={done.data} onEdit={setEditing} />
            ) : (
              <p className="text-ink-soft">{done.isPending ? 'Cargando…' : 'Todavía ninguna.'}</p>
            )}
          </Section>
        ) : (
          <Button variant="quiet" onClick={() => setShowDone(true)}>
            Ver las tareas hechas
          </Button>
        )}
      </div>
      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Editar tarea">
        {editing && <TaskForm task={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </>
  )
}

/** Type a task and press Enter: the quickest way to empty your head. */
function NewTask() {
  const [title, setTitle] = useState('')
  const create = $api.useMutation('post', '/api/tasks')

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    create.mutate(
      { body: { title, notes: '', due_on: null, done: false } },
      { onSuccess: () => setTitle('') },
    )
  }

  return (
    <form onSubmit={submit} className="mb-6 flex gap-2">
      <input
        aria-label="Nueva tarea"
        placeholder="Nueva tarea…"
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        className="min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 placeholder:text-ink-faint focus:border-accent"
      />
      <Button type="submit" disabled={create.isPending || !title.trim()}>
        Añadir
      </Button>
    </form>
  )
}

function TaskList({ tasks, onEdit }: { tasks: Task[]; onEdit: (task: Task) => void }) {
  const toggle = useToggleTask()
  const date = today()
  return (
    <Panel className="divide-y divide-line">
      {tasks.map((task) => (
        <div key={task.id} className="flex items-center gap-3 px-4 py-3">
          <Tick
            checked={task.done}
            label={task.title}
            onChange={(checked) => toggle(task, checked)}
          />
          <button type="button" onClick={() => onEdit(task)} className="min-w-0 flex-1 text-left">
            <span className={cx('block font-medium', task.done && 'text-ink-soft line-through')}>
              {task.title}
            </span>
            {task.notes && (
              <span className="block truncate text-sm text-ink-soft">{task.notes}</span>
            )}
          </button>
          {task.due_on && !task.done && (
            <span
              className={cx(
                'flex shrink-0 items-center gap-1 text-sm',
                task.due_on < date ? 'text-danger' : 'text-ink-soft',
              )}
            >
              {task.repeat && (
                <span title={repeatLabel(task.repeat)}>
                  <Repeat className="size-4" aria-hidden />
                  <span className="sr-only">{repeatLabel(task.repeat)},</span>
                </span>
              )}
              {formatRelativeDay(task.due_on, date)}
            </span>
          )}
        </div>
      ))}
    </Panel>
  )
}

// Habits --------------------------------------------------------------------------------------

function Habits() {
  const habits = $api.useQuery('get', '/api/habits')
  const [editing, setEditing] = useState<Habit | 'new' | null>(null)

  if (habits.isPending) return <Loading />
  if (habits.isError) return <LoadError retry={() => void habits.refetch()} />

  return (
    <>
      <p className="mb-4 max-w-prose text-ink-soft">
        Lo que quieres hacer cada día. Aparecen en Hoy para marcarlos.
      </p>
      {habits.data.length === 0 ? (
        <Empty action={<Button onClick={() => setEditing('new')}>Añadir un hábito</Button>}>
          Todavía no tienes hábitos.
        </Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {habits.data.map((habit) => (
              <button
                key={habit.id}
                type="button"
                onClick={() => setEditing(habit)}
                className="block w-full px-4 py-3 text-left font-medium hover:bg-accent-soft"
              >
                {habit.name}
              </button>
            ))}
          </Panel>
          <Button className="mt-4" onClick={() => setEditing('new')}>
            <Plus className="size-5" aria-hidden />
            Añadir un hábito
          </Button>
        </>
      )}
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nuevo hábito' : 'Editar hábito'}
      >
        {editing && (
          <HabitForm
            habit={editing === 'new' ? undefined : editing}
            position={habits.data.length}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}

function HabitForm({
  habit,
  position,
  onDone,
}: {
  habit?: Habit
  /** Where a new habit goes: after the existing ones. */
  position: number
  onDone: () => void
}) {
  const [name, setName] = useState(habit?.name ?? '')
  const create = $api.useMutation('post', '/api/habits')
  const update = $api.useMutation('put', '/api/habits/{habit_id}')
  const remove = $api.useMutation('delete', '/api/habits/{habit_id}')
  const busy = create.isPending || update.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    if (habit) {
      update.mutate(
        { params: { path: { habit_id: habit.id } }, body: { name, position: habit.position } },
        { onSuccess: onDone },
      )
    } else create.mutate({ body: { name, position } }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Hábito"
        required
        maxLength={120}
        placeholder="Leer 20 minutos"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
        autoFocus={!habit}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <FormActions>
        {habit && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { habit_id: habit.id } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {habit ? 'Guardar' : 'Añadir hábito'}
        </Button>
      </FormActions>
    </form>
  )
}
