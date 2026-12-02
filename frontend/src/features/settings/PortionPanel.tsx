// Tu ración: how much of a recipe's serving one eats. Planning a meal starts with it. The profile
// suggests one, with its reasoning in view, but only the person saves it.
import { useState, type FormEvent } from 'react'

import { $api, type PortionSuggestion, type Profile } from '../../api/client'
import { useSaveProfile } from '../../app/session'
import { formatNumber, parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { TextField } from '../../ui/Field'
import { LoadError, Loading, Panel, Section } from '../../ui/Page'
import { toast } from '../../ui/toast'
import { missingText, servingsText, suggestionSteps } from './portion'

// The API's limits for the factor: one decimal at most, as a meal's servings keep.
const MIN = 0.2
const MAX = 3

export function Portion({ profile }: { profile: Profile }) {
  const portion = $api.useQuery('get', '/api/profile/portion')
  // Here, not in the form: the form is remounted when the saved value changes, and a mutation's
  // own callbacks do not run once its component is gone.
  const save = useSaveProfile()
  const saveFactor = (factor: number) =>
    save.mutate({ portion_factor: factor }, { onSuccess: () => toast('Ración guardada.') })

  return (
    <Section title="Tu ración">
      <div className="grid gap-4">
        <p className="text-ink-soft">
          Las cantidades de una receta son para una ración. Tu ración dice cuántas de esas comes tú:
          al poner una receta en el menú, las raciones empiezan con ella y las puedes cambiar.
        </p>
        {/* Keyed by the saved value: a save, or one that fails and is refetched, resets it. */}
        <PortionForm
          key={profile.portion_factor}
          factor={profile.portion_factor}
          busy={save.isPending}
          onSave={saveFactor}
        />
        {portion.isPending ? (
          <Loading />
        ) : portion.isLoadingError ? (
          <LoadError retry={() => void portion.refetch()} />
        ) : (
          <Suggestion portion={portion.data} busy={save.isPending} onUse={saveFactor} />
        )}
      </div>
    </Section>
  )
}

type FormProps = { factor: number; busy: boolean; onSave: (factor: number) => void }

function PortionForm({ factor, busy, onSave }: FormProps) {
  const [value, setValue] = useState(formatNumber(factor))
  const [invalid, setInvalid] = useState(false)

  function submit(event: FormEvent) {
    event.preventDefault()
    const amount = parseNumber(value)
    if (
      amount === null ||
      amount < MIN ||
      amount > MAX ||
      Math.round(amount * 10) !== amount * 10
    ) {
      setInvalid(true)
      return
    }
    onSave(amount)
  }

  return (
    <form onSubmit={submit} className="grid gap-1.5">
      <div className="flex flex-wrap items-end gap-3">
        <div className="max-w-36">
          <TextField
            label="Raciones por comida"
            inputMode="decimal"
            required
            aria-invalid={invalid}
            value={value}
            onChange={(event) => {
              setValue(event.target.value)
              setInvalid(false)
            }}
          />
        </div>
        <Button type="submit" disabled={busy}>
          Guardar ración
        </Button>
      </div>
      {invalid && (
        <p role="alert" className="text-sm text-danger">
          Escribe un número entre 0,2 y 3 con un decimal como mucho, como 1 o 1,2.
        </p>
      )}
      <p className="text-sm text-ink-soft">
        Si te quedas con hambre, súbela un poco; si te sobra, bájala.
      </p>
    </form>
  )
}

type SuggestionProps = {
  portion: PortionSuggestion
  busy: boolean
  onUse: (factor: number) => void
}

function Suggestion({ portion, busy, onUse }: SuggestionProps) {
  const steps = suggestionSteps(portion)
  const suggested = portion.suggested

  return (
    <Panel className="grid gap-3 px-4 py-4">
      {suggested != null ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              Según tu perfil: <strong>{servingsText(suggested)}</strong>
            </p>
            {suggested === portion.portion_factor ? (
              <p className="text-sm text-ink-soft">Es la que tienes.</p>
            ) : (
              <Button variant="outline" disabled={busy} onClick={() => onUse(suggested)}>
                Usar {formatNumber(suggested)}
              </Button>
            )}
          </div>
          <details>
            <summary className="cursor-pointer text-sm font-medium text-accent">
              Cómo se calcula
            </summary>
            <ol className="mt-2 grid list-decimal gap-1.5 pl-5 text-sm text-ink-soft">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        </>
      ) : portion.under_18 ? (
        <p className="text-ink-soft">
          La fórmula es para adultos: con menos de 18 años no se sugiere una ración.
        </p>
      ) : (
        <p className="text-ink-soft">
          Para sugerirte una ración falta {missingText(portion.missing)}. Todo es opcional.
        </p>
      )}
      <p className="text-sm text-ink-soft">
        Es una orientación, no un consejo médico: no conoce tu salud ni tus objetivos. Si sigues una
        pauta de un profesional, manda la pauta. La sugerencia nunca cambia tu ración: solo cambia
        cuando la guardas tú.
      </p>
    </Panel>
  )
}
