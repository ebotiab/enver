// Cuerpo: weight over time against the target, and every measurement to correct it.
import { Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Measurement } from '../../api/client'
import { useProfile } from '../../app/session'
import { formatDayMonth } from '../../lib/dates'
import { formatNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { LineChart } from '../../ui/LineChart'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { formatKg, measurementDetail, targetDistance, weightChange, weights } from './body'
import { MeasurementForm } from './MeasurementForm'

export function BodyView() {
  const measurements = $api.useQuery('get', '/api/measurements')
  // The target only adds a line and a sentence: the screen does not wait for the profile.
  const target = useProfile().data?.target_weight_kg ?? null
  const [editing, setEditing] = useState<Measurement | 'new' | null>(null)

  if (measurements.isPending) return <Loading />
  if (measurements.isLoadingError) return <LoadError retry={() => void measurements.refetch()} />
  const series = weights(measurements.data)
  const latest = series.at(-1)
  const change = weightChange(series)
  const add = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Anotar peso
    </Button>
  )

  return (
    <>
      {measurements.data.length === 0 ? (
        <Empty action={add}>Todavía no has anotado tu peso.</Empty>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
            {latest ? (
              <div>
                <p className="font-display text-4xl font-semibold tracking-tight">
                  {formatKg(latest.kg)}
                </p>
                <p className="text-ink-soft">
                  {change ?? `Medido el ${formatDayMonth(latest.day)}`}
                </p>
                {target != null && (
                  <p className="text-ink-soft">{targetDistance(latest.kg, target)}</p>
                )}
              </div>
            ) : (
              <p className="text-ink-soft">Todavía no has anotado tu peso.</p>
            )}
            {add}
          </div>
          {series.length > 1 && (
            // LineChart's drawing is as wide as its figure and does not give way to the axis beside
            // it, so the line ran past the panel: let it shrink here.
            <Panel className="p-4">
              <LineChart
                label="Peso en kilos"
                points={series.map((weight) => ({
                  label: formatDayMonth(weight.day),
                  value: weight.kg,
                }))}
                // Bare numbers on the axis: the unit would not fit beside the chart on a phone.
                format={(kg) => formatNumber(kg, 1)}
                target={target}
              />
            </Panel>
          )}
          <Section title="Mediciones" className="mt-8">
            <Panel className="divide-y divide-line overflow-hidden">
              {measurements.data.toReversed().map((measurement) => (
                <button
                  key={measurement.day}
                  type="button"
                  onClick={() => setEditing(measurement)}
                  className="flex min-h-12 w-full items-baseline gap-3 px-4 py-3 text-left hover:bg-accent-soft"
                >
                  <span className="w-24 shrink-0 text-ink-soft">
                    {formatDayMonth(measurement.day)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{measurementDetail(measurement)}</span>
                    {measurement.note && (
                      <span className="block text-sm text-ink-soft">{measurement.note}</span>
                    )}
                  </span>
                </button>
              ))}
            </Panel>
          </Section>
        </>
      )}
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Anotar peso' : 'Editar medición'}
      >
        {editing && (
          <MeasurementForm
            measurement={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}
