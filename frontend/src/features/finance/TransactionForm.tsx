import { useState, type FormEvent } from 'react'

import { $api, type Transaction } from '../../api/client'
import { useProfile } from '../../app/session'
import { addMonths, monthOf, today } from '../../lib/dates'
import { moneyInput, parseMoney } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { CheckField, FormActions, SelectField, TextField } from '../../ui/Field'
import { investedAccounts } from './accounts'
import { KIND_LABELS } from './labels'
import { knownDescriptions, lastCategory } from './movements'

type Kind = Transaction['kind']

type Props = {
  /** The movement to edit; omit to record one. */
  transaction?: Transaction
  onDone: () => void
}

export function TransactionForm({ transaction, onDone }: Props) {
  const categories = $api.useQuery('get', '/api/categories')
  const [amount, setAmount] = useState(moneyInput(transaction?.amount_cents))
  const [description, setDescription] = useState(transaction?.description ?? '')
  const [kind, setKind] = useState<Kind>(transaction?.kind ?? 'expense')
  const wasIncome = transaction?.kind === 'income'
  const [categoryId, setCategoryId] = useState(
    wasIncome ? '' : String(transaction?.category_id ?? ''),
  )
  // An income has its own categories (a salary, interest…): where the money comes from.
  const sources = $api.useQuery('get', '/api/categories', {
    params: { query: { kind: 'income' } },
  })
  const [sourceId, setSourceId] = useState(wasIncome ? String(transaction.category_id ?? '') : '')
  // Only one of them is sent: a category that is not of this kind is never offered nor saved.
  const offeredSources = (sources.data ?? []).filter(
    (source) => source.kind === 'income' && (!source.archived || String(source.id) === sourceId),
  )
  const source = offeredSources.find((candidate) => String(candidate.id) === sourceId)
  // While the list has not come (or failed), an income keeps the category it had: saving
  // another change must not take it away.
  const incomeCategory = sources.data ? (source?.id ?? null) : sourceId ? Number(sourceId) : null
  // An investment or a withdrawal can say which account it went into or came out of: that is
  // what the account's "aportado" adds up. Null until the person chooses: a movement saved
  // without touching this keeps the account it had (an imported one, its bank's).
  const accounts = $api.useQuery('get', '/api/accounts')
  const invested = investedAccounts(accounts.data ?? [])
  const [chosenAccount, setChosenAccount] = useState<string | null>(null)
  const linked = invested.some((account) => account.id === transaction?.account_id)
    ? String(transaction?.account_id)
    : ''
  const [day, setDay] = useState(transaction?.day ?? today())
  // Sharing, shown only with the shared-expenses module on. Off, a movement keeps how it was
  // shared: the form only changes what it shows.
  const sharing = useProfile().data?.shared_expenses ?? false
  const [shared, setShared] = useState(transaction?.split_count != null)
  const [people, setPeople] = useState(String(transaction?.split_count ?? 2))
  const [paidByMe, setPaidByMe] = useState(transaction?.paid_by_me ?? true)
  const [settled, setSettled] = useState(transaction?.settled ?? false)
  const [invalid, setInvalid] = useState(false)
  const create = $api.useMutation('post', '/api/transactions')
  const update = $api.useMutation('put', '/api/transactions/{transaction_id}')
  const remove = $api.useMutation('delete', '/api/transactions/{transaction_id}')
  const busy = create.isPending || update.isPending || remove.isPending
  const categorized = kind === 'expense' || kind === 'refund'
  const moves = kind === 'investment' || kind === 'withdrawal'
  // What was written down this month and the one before: a description used there completes
  // itself and, for a new expense, brings the category it had the last time.
  const month = monthOf(today())
  const recent = $api.useQuery('get', '/api/transactions', { params: { query: { month } } })
  const earlier = $api.useQuery('get', '/api/transactions', {
    params: { query: { month: addMonths(month, -1) } },
  })
  const known = [...(recent.data ?? []), ...(earlier.data ?? [])]
  // Once the person picks a category themselves, nothing is proposed over it.
  const [picked, setPicked] = useState(false)
  const last = !transaction && !picked && categorized ? lastCategory(description, known) : null
  // A category that has been archived since, or is gone, is never proposed.
  const proposed =
    categories.data?.find((category) => category.id === last && !category.archived)?.id ?? null
  const shownCategory = proposed != null ? String(proposed) : categoryId

  /**
   * What to say about the account, if anything. Not saying it keeps the one the movement had:
   * that is how one imported from a bank stays the bank's. A link to a fund is taken away when
   * the person chooses none, or when the movement stops being an investment or a withdrawal.
   */
  function linking(): { account_id?: number | null } {
    if (moves && chosenAccount) return { account_id: Number(chosenAccount) }
    if (moves && chosenAccount === null) return {}
    return linked ? { account_id: null } : {}
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const cents = parseMoney(amount)
    if (!cents) {
      setInvalid(true)
      return
    }
    const isShared = kind === 'expense' && shared
    const body = {
      day,
      description,
      amount_cents: cents,
      kind,
      category_id:
        kind === 'income'
          ? incomeCategory
          : categorized && shownCategory
            ? Number(shownCategory)
            : null,
      account: transaction?.account ?? '',
      source: transaction?.source ?? 'manual',
      split_count: isShared ? Number(people) : null,
      paid_by_me: isShared ? paidByMe : true,
      settled: isShared ? settled : false,
      ...linking(),
    }
    if (transaction) {
      const path = { transaction_id: transaction.id }
      update.mutate({ params: { path }, body }, { onSuccess: onDone })
    } else create.mutate({ body }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <TextField
          label="Importe"
          inputMode="decimal"
          placeholder="0,00"
          required
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
          autoFocus={!transaction}
          aria-invalid={invalid}
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value)
            setInvalid(false)
          }}
        />
        <SelectField
          label="Tipo"
          value={kind}
          onChange={(event) => setKind(event.target.value as Kind)}
        >
          {Object.entries(KIND_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe un importe mayor que cero, por ejemplo 12,50.
        </p>
      )}
      <TextField
        label="Concepto"
        required
        maxLength={200}
        list="conceptos-usados"
        autoComplete="off"
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      <datalist id="conceptos-usados">
        {knownDescriptions(known).map((used) => (
          <option key={used} value={used}>
            {used}
          </option>
        ))}
      </datalist>
      <div className="grid grid-cols-2 gap-3">
        {kind === 'income' && offeredSources.length > 0 && (
          <SelectField
            label="Categoría"
            value={source ? sourceId : ''}
            onChange={(event) => setSourceId(event.target.value)}
          >
            <option value="">Sin categoría</option>
            {offeredSources.map((each) => (
              <option key={each.id} value={each.id}>
                {each.name}
              </option>
            ))}
          </SelectField>
        )}
        {categorized && (
          <SelectField
            label="Categoría"
            hint={proposed != null ? 'propuesta' : undefined}
            value={shownCategory}
            onChange={(event) => {
              setCategoryId(event.target.value)
              setPicked(true)
            }}
          >
            <option value="">Sin categoría</option>
            {categories.data
              ?.filter((category) => !category.archived || String(category.id) === shownCategory)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </SelectField>
        )}
        {moves && invested.length > 0 && (
          <SelectField
            label={kind === 'investment' ? 'A qué cuenta' : 'De qué cuenta'}
            value={chosenAccount ?? linked}
            onChange={(event) => setChosenAccount(event.target.value)}
          >
            <option value="">Sin cuenta</option>
            {invested.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </SelectField>
        )}
        <TextField
          label="Día"
          type="date"
          required
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
      </div>
      {sharing && kind === 'expense' && (
        <div className="grid gap-3">
          <CheckField
            label="Gasto compartido"
            hint="A partes iguales. Solo tu parte cuenta como gasto."
            checked={shared}
            onChange={(event) => setShared(event.target.checked)}
          />
          {shared && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Personas"
                  hint="contándote"
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={20}
                  required
                  value={people}
                  onChange={(event) => setPeople(event.target.value)}
                />
                <SelectField
                  label="Lo pagó"
                  value={paidByMe ? 'me' : 'other'}
                  onChange={(event) => setPaidByMe(event.target.value === 'me')}
                >
                  <option value="me">Yo</option>
                  <option value="other">Otra persona</option>
                </SelectField>
              </div>
              <CheckField
                label="Saldado"
                hint="Ya se ha devuelto lo que tocaba."
                checked={settled}
                onChange={(event) => setSettled(event.target.checked)}
              />
            </>
          )}
        </div>
      )}
      <FormActions>
        {transaction && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate(
                { params: { path: { transaction_id: transaction.id } } },
                { onSuccess: onDone },
              )
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          {transaction ? 'Guardar' : 'Anotar'}
        </Button>
      </FormActions>
    </form>
  )
}
