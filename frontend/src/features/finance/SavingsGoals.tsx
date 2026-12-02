// Objetivos de ahorro: an amount to have by a date, how much is left and what to put aside each
// month. What is saved is an account's latest value, or what the person notes by hand.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Account, type SavingsGoal } from '../../api/client'
import { useCurrency } from '../../app/session'
import { cx } from '../../lib/cx'
import { formatDayMonth } from '../../lib/dates'
import { Button } from '../../ui/Button'
import { Meter } from '../../ui/Meter'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { GoalForm } from './GoalForm'
import { goalPace, goalStanding } from './goals'

export function SavingsGoals({ accounts }: { accounts: readonly Account[] }) {
  const currency = useCurrency()
  const goals = $api.useQuery('get', '/api/savings-goals')
  const [editing, setEditing] = useState<SavingsGoal | 'new' | null>(null)
  const addButton = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Nuevo objetivo
    </Button>
  )

  return (
    <Section title="Objetivos de ahorro">
      {goals.isPending ? (
        <Loading />
      ) : goals.isLoadingError ? (
        <LoadError retry={() => void goals.refetch()} />
      ) : goals.data.length === 0 ? (
        <Empty action={addButton}>
          Todavía no tienes objetivos. Pon un importe y una fecha y verás cuánto te falta.
        </Empty>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {goals.data.map((goal) => {
              const account = accounts.find((candidate) => candidate.id === goal.account_id)
              const pace = goalPace(goal, currency)
              return (
                <button
                  key={goal.id}
                  type="button"
                  onClick={() => setEditing(goal)}
                  className="block w-full px-4 py-3 text-left first:rounded-t-2xl last:rounded-b-2xl hover:bg-accent-soft"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate font-medium">{goal.name}</span>
                    <span className="shrink-0 text-sm text-ink-soft">
                      Para el {formatDayMonth(goal.target_day)}
                    </span>
                  </span>
                  <span className="mt-2 block">
                    {/* Past the target the bar stays full, not red: saving more is no excess. */}
                    <Meter
                      value={Math.min(Math.max(goal.current_cents, 0), goal.target_cents)}
                      max={goal.target_cents}
                      label={`Ahorrado para ${goal.name}`}
                    />
                  </span>
                  <span
                    className={cx(
                      'mt-1.5 block text-sm',
                      goal.remaining_cents <= 0 ? 'font-medium text-accent' : 'text-ink-soft',
                    )}
                  >
                    {goalStanding(goal, currency)}
                    {account && ` · en ${account.name}`}
                  </span>
                  {pace && <span className="block text-sm text-ink-soft">{pace}</span>}
                </button>
              )
            })}
          </Panel>
          <div className="mt-4">{addButton}</div>
        </>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nuevo objetivo' : 'Editar objetivo'}
      >
        {editing && (
          <GoalForm
            goal={editing === 'new' ? undefined : editing}
            accounts={accounts}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </Section>
  )
}
