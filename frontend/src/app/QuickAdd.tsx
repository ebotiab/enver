// "Añadir": the fastest way to write something down, from any screen. A sentence for the
// assistant first, where the installation has one; then the forms: it opens on what the current
// area would add and lets the person switch.
import { useState } from 'react'
import { useLocation } from 'react-router'

import { EventForm } from '../features/agenda/EventForm'
import { TaskForm } from '../features/agenda/TaskForm'
import { TransactionForm } from '../features/finance/TransactionForm'
import { MeasurementForm } from '../features/training/MeasurementForm'
import { WorkoutForm } from '../features/training/WorkoutForm'
import { cx } from '../lib/cx'
import { Sheet } from '../ui/Sheet'
import { accent, areaOfPath, type AreaName } from './areas'
import { Assistant } from './Assistant'

const KINDS = [
  { kind: 'task', label: 'Tarea', area: 'agenda' },
  { kind: 'event', label: 'Cita', area: 'agenda' },
  { kind: 'expense', label: 'Gasto', area: 'money' },
  { kind: 'workout', label: 'Entreno', area: 'training' },
  { kind: 'weight', label: 'Peso', area: 'training' },
] as const satisfies readonly { kind: string; label: string; area: AreaName }[]

type Kind = (typeof KINDS)[number]['kind']

const FIRST_BY_AREA: Record<AreaName, Kind> = {
  today: 'task',
  agenda: 'task',
  training: 'workout',
  meals: 'task',
  money: 'expense',
}

export function QuickAdd({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { pathname } = useLocation()
  const [chosen, setChosen] = useState<Kind | null>(null)
  const kind = chosen ?? FIRST_BY_AREA[areaOfPath(pathname).name]
  const current = KINDS.find((candidate) => candidate.kind === kind) ?? KINDS[0]

  function close() {
    setChosen(null)
    onClose()
  }

  return (
    <Sheet open={open} onClose={close} title="Añadir">
      <Assistant />
      <div style={accent(current.area)}>
        <div role="tablist" aria-label="Qué añadir" className="mb-5 flex flex-wrap gap-2">
          {KINDS.map((option) => (
            <button
              key={option.kind}
              type="button"
              role="tab"
              aria-selected={option.kind === kind}
              onClick={() => setChosen(option.kind)}
              style={accent(option.area)}
              className={cx(
                'rounded-full border px-3.5 py-1.5 font-medium transition-colors',
                option.kind === kind
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-line text-ink-soft hover:border-accent hover:text-ink',
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        {/* `key` gives each kind its own fresh form. */}
        {kind === 'task' && <TaskForm key="task" onDone={close} />}
        {kind === 'event' && <EventForm key="event" onDone={close} />}
        {kind === 'expense' && <TransactionForm key="expense" onDone={close} />}
        {kind === 'workout' && <WorkoutForm key="workout" onDone={close} />}
        {kind === 'weight' && <MeasurementForm key="weight" onDone={close} />}
      </div>
    </Sheet>
  )
}
