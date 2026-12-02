// Templates of a week's menu ("Semana A", "Semana B"): save the week shown, apply one, delete one.
import { ArrowLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { $api, type Meal, type MenuTemplate } from '../../api/client'
import { statusOf } from '../../api/errors'
import { Button } from '../../ui/Button'
import { DeleteButton } from '../../ui/DeleteButton'
import { FormActions, TextField } from '../../ui/Field'
import { Empty, LoadError, Loading } from '../../ui/Page'
import { CopyForm } from './CopyMenu'
import { copyFailed, finish, placed } from './copying'

type Props = {
  monday: string
  /** The meals of the week shown. */
  meals: readonly Meal[] | undefined
  onDone: () => void
}

export function MenuTemplates({ monday, meals, onDone }: Props) {
  const templates = $api.useQuery('get', '/api/menu-templates')
  const [applying, setApplying] = useState<MenuTemplate | null>(null)

  if (templates.isPending) return <Loading />
  if (templates.isLoadingError) return <LoadError retry={() => void templates.refetch()} />
  if (applying) {
    return (
      <ApplyTemplate
        template={applying}
        monday={monday}
        meals={meals}
        onBack={() => setApplying(null)}
        onDone={onDone}
      />
    )
  }
  return (
    <div className="grid gap-6">
      {templates.data.length === 0 ? (
        <Empty>
          Guarda una semana como plantilla para repetirla otra vez: «Semana A», «Semana B»…
        </Empty>
      ) : (
        <ul aria-label="Plantillas" className="divide-y divide-line">
          {templates.data.map((template) => (
            <TemplateRow
              key={template.id}
              template={template}
              onApply={() => setApplying(template)}
            />
          ))}
        </ul>
      )}
      <SaveTemplate monday={monday} empty={meals !== undefined && meals.length === 0} />
    </div>
  )
}

function TemplateRow({ template, onApply }: { template: MenuTemplate; onApply: () => void }) {
  const remove = $api.useMutation('delete', '/api/menu-templates/{template_id}')
  const count = template.meals.length
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{template.name}</p>
        <p className="text-sm text-ink-soft">{count === 1 ? '1 comida' : `${count} comidas`}</p>
      </div>
      <DeleteButton
        disabled={remove.isPending}
        onDelete={() => remove.mutate({ params: { path: { template_id: template.id } } })}
      />
      <Button variant="outline" onClick={onApply}>
        Aplicar
      </Button>
    </li>
  )
}

function SaveTemplate({ monday, empty }: { monday: string; empty: boolean }) {
  const [name, setName] = useState('')
  const [taken, setTaken] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const save = $api.useMutation('post', '/api/menu-templates')

  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate(
      { body: { name: name.trim(), week: monday } },
      {
        onSuccess: (template) => {
          setSaved(template.name)
          setName('')
        },
        onError: (error) => setTaken(statusOf(error) === 409),
      },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-3 border-t border-line pt-4">
      <TextField
        label="Guardar esta semana como plantilla"
        required
        maxLength={60}
        placeholder="Semana A"
        aria-invalid={taken}
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setTaken(false)
          setSaved(null)
        }}
      />
      {taken && (
        <p role="alert" className="text-sm text-danger">
          Ya hay una plantilla con ese nombre.
        </p>
      )}
      {saved && <output className="block text-sm text-ink-soft">Guardada como «{saved}».</output>}
      <FormActions>
        {empty && (
          <p className="mr-auto text-sm text-ink-soft">Esta semana no tiene comidas que guardar.</p>
        )}
        <Button type="submit" disabled={save.isPending || empty}>
          Guardar plantilla
        </Button>
      </FormActions>
    </form>
  )
}

function ApplyTemplate({
  template,
  monday,
  meals,
  onBack,
  onDone,
}: {
  template: MenuTemplate
  monday: string
  meals: readonly Meal[] | undefined
  onBack: () => void
  onDone: () => void
}) {
  const apply = $api.useMutation('post', '/api/menu-templates/{template_id}/apply')
  return (
    <CopyForm
      source={template.meals}
      target={meals && placed(meals)}
      submitLabel="Aplicar"
      busy={apply.isPending}
      onCopy={(days, replace) =>
        apply.mutate(
          {
            params: { path: { template_id: template.id } },
            body: { week: monday, days, replace },
          },
          { onSuccess: (result) => finish(result.copied, onDone), onError: copyFailed },
        )
      }
    >
      <div className="flex items-center gap-2">
        <Button variant="quiet" className="-ml-2" onClick={onBack}>
          <ArrowLeft className="size-4" aria-hidden />
          Plantillas
        </Button>
      </div>
      <p>
        Aplicar <span className="font-medium">«{template.name}»</span> a esta semana.
      </p>
    </CopyForm>
  )
}
