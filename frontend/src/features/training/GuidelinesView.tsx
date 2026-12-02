// Indicaciones: what someone was told to keep in mind while training (a physio's advice, a
// temporary restriction), in force, coming, and the history of past ones.
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'

import { $api, type Guideline, type Routine } from '../../api/client'
import { Button, IconButton } from '../../ui/Button'
import { Empty, LoadError, Loading, Panel, Section } from '../../ui/Page'
import { Sheet } from '../../ui/Sheet'
import { GuidelineForm } from './GuidelineForm'
import { periodLabel, routinesLabel } from './guidelines'

const SECTIONS = [
  { state: 'current', title: 'Vigentes' },
  { state: 'upcoming', title: 'Próximas' },
  { state: 'past', title: 'Historial' },
] as const

export function GuidelinesView() {
  const guidelines = $api.useQuery('get', '/api/guidelines')
  const routines = $api.useQuery('get', '/api/routines')
  const [editing, setEditing] = useState<Guideline | 'new' | null>(null)

  if (guidelines.isPending) return <Loading />
  if (guidelines.isLoadingError) return <LoadError retry={() => void guidelines.refetch()} />

  const add = (
    <Button onClick={() => setEditing('new')}>
      <Plus className="size-5" aria-hidden />
      Nueva indicación
    </Button>
  )
  return (
    <>
      <p className="mb-4 text-ink-soft">
        Pautas y restricciones que quieres tener a la vista al planificar la semana y al registrar
        un entreno.
      </p>
      {guidelines.data.length === 0 ? (
        <Empty action={add}>Todavía no tienes indicaciones.</Empty>
      ) : (
        <>
          {SECTIONS.map(({ state, title }) => {
            const shown = guidelines.data.filter((guideline) => guideline.state === state)
            if (shown.length === 0) return null
            return (
              <Section key={state} title={title}>
                <Panel className="divide-y divide-line">
                  {shown.map((guideline) => (
                    <GuidelineRow
                      key={guideline.id}
                      guideline={guideline}
                      routines={routines.data ?? []}
                      onEdit={() => setEditing(guideline)}
                    />
                  ))}
                </Panel>
              </Section>
            )
          })}
          <div className="mt-4">{add}</div>
        </>
      )}
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nueva indicación' : 'Editar indicación'}
      >
        {editing && (
          <GuidelineForm
            guideline={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        )}
      </Sheet>
    </>
  )
}

function GuidelineRow({
  guideline,
  routines,
  onEdit,
}: {
  guideline: Guideline
  routines: Routine[]
  onEdit: () => void
}) {
  return (
    <div className="flex items-start gap-2 py-3 pr-2 pl-4">
      <div className="min-w-0 flex-1">
        <p className="font-medium">{guideline.title}</p>
        {guideline.body && <p className="whitespace-pre-line text-ink-soft">{guideline.body}</p>}
        <p className="mt-1 text-sm text-ink-soft">
          {periodLabel(guideline)}. {routinesLabel(guideline, routines)}.
        </p>
      </div>
      <IconButton label={`Editar ${guideline.title}`} onClick={onEdit}>
        <Pencil className="size-5" aria-hidden />
      </IconButton>
    </div>
  )
}
