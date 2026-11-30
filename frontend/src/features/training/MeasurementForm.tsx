import { useState, type FormEvent } from 'react'

import { $api, type Measurement } from '../../api/client'
import { today } from '../../lib/dates'
import { formatNumber, parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextField } from '../../ui/Field'

type Props = {
  /** The measurement to correct; omit to record today's. */
  measurement?: Measurement
  onDone: () => void
}

function numberInput(value: number | null | undefined): string {
  return value == null ? '' : formatNumber(value)
}

/** Weight and waist of a day. There is one measurement per day: saving again corrects it. */
export function MeasurementForm({ measurement, onDone }: Props) {
  const [day, setDay] = useState(measurement?.day ?? today())
  const [weight, setWeight] = useState(numberInput(measurement?.weight_kg))
  const [waist, setWaist] = useState(numberInput(measurement?.waist_cm))
  const [note, setNote] = useState(measurement?.note ?? '')
  const [invalid, setInvalid] = useState(false)
  const save = $api.useMutation('put', '/api/measurements/{day}')
  const remove = $api.useMutation('delete', '/api/measurements/{day}')
  const busy = save.isPending || remove.isPending

  function submit(event: FormEvent) {
    event.preventDefault()
    const weightKg = parseNumber(weight)
    const waistCm = parseNumber(waist)
    if (weightKg == null && waistCm == null) {
      setInvalid(true)
      return
    }
    save.mutate(
      { params: { path: { day } }, body: { weight_kg: weightKg, waist_cm: waistCm, note } },
      { onSuccess: onDone },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Peso"
          hint="kg"
          inputMode="decimal"
          placeholder="72,5"
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- the sheet opens to type this
          autoFocus={!measurement}
          value={weight}
          onChange={(event) => {
            setWeight(event.target.value)
            setInvalid(false)
          }}
        />
        <TextField
          label="Cintura"
          hint="cm, opcional"
          inputMode="decimal"
          value={waist}
          onChange={(event) => {
            setWaist(event.target.value)
            setInvalid(false)
          }}
        />
      </div>
      {invalid && (
        <p role="alert" className="-mt-2 text-sm text-danger">
          Escribe el peso o la cintura, por ejemplo 72,5.
        </p>
      )}
      <TextField
        label="Día"
        type="date"
        required
        max={today()}
        disabled={Boolean(measurement)}
        value={day}
        onChange={(event) => setDay(event.target.value)}
      />
      <TextField
        label="Nota"
        hint="opcional"
        maxLength={500}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <FormActions>
        {measurement && (
          <DeleteButton
            disabled={busy}
            onDelete={() =>
              remove.mutate({ params: { path: { day: measurement.day } } }, { onSuccess: onDone })
            }
          />
        )}
        <Button type="submit" disabled={busy}>
          Guardar
        </Button>
      </FormActions>
    </form>
  )
}
