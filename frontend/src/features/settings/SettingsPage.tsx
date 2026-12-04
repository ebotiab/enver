// Settings: who you are, your copy of the data, and how other programs reach your account.
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'

import { $api, api, type Profile } from '../../api/client'
import { useProfile, useSaveProfile, useSession } from '../../app/session'
import { formatDayMonth, today } from '../../lib/dates'
import { formatNumber, parseNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { CheckField, FormActions, SelectField, TextAreaField, TextField } from '../../ui/Field'
import { LoadError, Loading, PageHeader, Panel, Section } from '../../ui/Page'
import { toast } from '../../ui/toast'
import { AutomaticBackups } from './AutomaticBackups'
import { ContextNotes } from './ContextNotes'
import { ExternalCalendars } from './ExternalCalendars'
import { PhoneTimer } from './PhoneTimer'
import { Portion } from './PortionPanel'
import { ACTIVITY_LABELS, SEX_LABELS } from './portion'

export function SettingsPage() {
  const profile = useProfile()
  const { user, signOut } = useSession()

  return (
    <div className="max-w-2xl">
      <PageHeader title="Ajustes" subtitle={user.email} />
      <Section title="Tu perfil">
        {profile.isPending ? (
          <Loading />
        ) : profile.isLoadingError ? (
          <LoadError retry={() => void profile.refetch()} />
        ) : (
          <ProfileForm profile={profile.data} />
        )}
      </Section>
      {profile.data && <Portion profile={profile.data} />}
      {profile.data && <DayRoutineForm profile={profile.data} />}
      {/* Keyed by the saved value: a save that fails and is refetched resets the switch. */}
      {profile.data && (
        <Modules key={String(profile.data.shared_expenses)} profile={profile.data} />
      )}
      <PhoneTimer />
      <ExternalCalendars />
      <ContextNotes />
      <Backup />
      <AutomaticBackups />
      <Section title="Otros programas">
        <Panel className="grid gap-2 px-4 py-4 text-ink-soft">
          <p>
            Un asistente o un script puede leer y anotar en tu cuenta con una clave de API. Se crea
            desde la terminal del servidor y se puede revocar cuando quieras:
          </p>
          <code className="overflow-x-auto rounded-lg bg-paper px-3 py-2 text-sm text-ink">
            enver api-keys create --email {user.email} --name asistente
          </code>
          <p>
            La referencia de la API está en <code className="text-ink">/api/docs</code>.
          </p>
        </Panel>
      </Section>
      <Section title="Sesión">
        <Button variant="outline" onClick={signOut}>
          Cerrar sesión
        </Button>
      </Section>
    </div>
  )
}

function ProfileForm({ profile }: { profile: Profile }) {
  const [name, setName] = useState(profile.display_name)
  const [height, setHeight] = useState(
    profile.height_cm == null ? '' : formatNumber(profile.height_cm),
  )
  const [target, setTarget] = useState(
    profile.target_weight_kg == null ? '' : formatNumber(profile.target_weight_kg),
  )
  const [currency, setCurrency] = useState(profile.currency)
  const [birthYear, setBirthYear] = useState(String(profile.birth_year ?? ''))
  const [sex, setSex] = useState<Profile['sex']>(profile.sex)
  const [activity, setActivity] = useState<Profile['activity_level']>(profile.activity_level)
  const [notes, setNotes] = useState(profile.assistant_notes)
  const save = useSaveProfile()
  // The last weight lives in Entreno; here it is only shown, next to the height.
  const portion = $api.useQuery('get', '/api/profile/portion')
  const weight = portion.data?.weight_kg
  const weightDay = portion.data?.weight_day

  function submit(event: FormEvent) {
    event.preventDefault()
    save.mutate(
      {
        display_name: name,
        currency: currency.toUpperCase(),
        height_cm: parseNumber(height),
        target_weight_kg: parseNumber(target),
        birth_year: birthYear ? Number(birthYear) : null,
        sex,
        activity_level: activity,
        assistant_notes: notes,
      },
      { onSuccess: () => toast('Perfil guardado.') },
    )
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <TextField
        label="Cómo te llamas"
        maxLength={80}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid grid-cols-3 gap-3">
        <TextField
          label="Altura"
          hint="cm"
          inputMode="decimal"
          value={height}
          onChange={(event) => setHeight(event.target.value)}
        />
        <TextField
          label="Peso objetivo"
          hint="kg"
          inputMode="decimal"
          value={target}
          onChange={(event) => setTarget(event.target.value)}
        />
        <TextField
          label="Moneda"
          pattern="[A-Za-z]{3}"
          maxLength={3}
          required
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
        />
      </div>
      <p className="-mt-2 text-sm text-ink-soft">
        {weight != null && weightDay
          ? `Último peso: ${formatNumber(weight)} kg, el ${formatDayMonth(weightDay)}. Se apunta en Entreno.`
          : 'Sin peso apuntado: se apunta en Entreno.'}
      </p>
      <fieldset className="grid gap-3">
        <legend className="mb-1.5 text-sm text-ink-soft">
          Para calcular tu ración, todo opcional:
        </legend>
        <div className="grid grid-cols-2 gap-3">
          <TextField
            label="Año de nacimiento"
            type="number"
            inputMode="numeric"
            min={1900}
            max={Number(today().slice(0, 4))}
            step={1}
            value={birthYear}
            onChange={(event) => setBirthYear(event.target.value)}
          />
          <SelectField
            label="Sexo"
            value={sex ?? ''}
            onChange={(event) => setSex((event.target.value || null) as Profile['sex'])}
          >
            <option value="">Sin indicar</option>
            {Object.entries(SEX_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </SelectField>
        </div>
        <SelectField
          label="Nivel de actividad"
          value={activity ?? ''}
          onChange={(event) =>
            setActivity((event.target.value || null) as Profile['activity_level'])
          }
        >
          <option value="">Sin indicar</option>
          {Object.entries(ACTIVITY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      </fieldset>
      <div className="grid gap-1.5">
        <TextAreaField
          label="Notas para asistentes"
          rows={5}
          maxLength={8000}
          aria-describedby="assistant-notes-help"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
        <p id="assistant-notes-help" className="text-sm text-ink-soft">
          Lo que un asistente debe saber antes de apuntar o planificar algo por ti: cómo comes, cómo
          entrenas, qué no debe dar por hecho.
        </p>
      </div>
      <p className="text-sm text-ink-soft">
        Zona horaria: {profile.timezone ?? 'la de este navegador'}. Con ella se decide qué día es
        hoy.
      </p>
      <FormActions>
        <Button type="submit" disabled={save.isPending}>
          Guardar perfil
        </Button>
      </FormActions>
    </form>
  )
}

const ROUTINE_FIELDS = [
  { key: 'wake_up', label: 'Te levantas' },
  { key: 'breakfast', label: 'Desayuno' },
  { key: 'lunch', label: 'Comida' },
  { key: 'snack', label: 'Merienda' },
  { key: 'dinner', label: 'Cena' },
  { key: 'bed', label: 'Te acuestas' },
] as const satisfies readonly { key: keyof Profile['day_routine']; label: string }[]

type Routine = Profile['day_routine']

/** The hours of a working day: Hoy puts the meals at theirs from Monday to Friday. */
function DayRoutineForm({ profile }: { profile: Profile }) {
  const [hours, setHours] = useState(() =>
    Object.fromEntries(
      ROUTINE_FIELDS.map(({ key }) => [key, profile.day_routine[key]?.slice(0, 5) ?? '']),
    ),
  )
  const save = useSaveProfile()

  function submit(event: FormEvent) {
    event.preventDefault()
    const day_routine = Object.fromEntries(
      ROUTINE_FIELDS.map(({ key }) => [key, hours[key] || null]),
    ) as Routine
    save.mutate({ day_routine }, { onSuccess: () => toast('Rutina guardada.') })
  }

  return (
    <Section title="Un día laborable">
      <form onSubmit={submit} className="grid gap-4">
        <p className="text-ink-soft">
          Con tus horas de lunes a viernes, Hoy pone cada comida a su hora en la línea del día. Deja
          en blanco lo que no quieras fijar.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {ROUTINE_FIELDS.map(({ key, label }) => (
            <TextField
              key={key}
              label={label}
              type="time"
              value={hours[key]}
              onChange={(event) => setHours({ ...hours, [key]: event.target.value })}
            />
          ))}
        </div>
        <FormActions>
          <Button type="submit" disabled={save.isPending}>
            Guardar rutina
          </Button>
        </FormActions>
      </form>
    </Section>
  )
}

/** The parts of the app that only some people need: off until turned on. */
function Modules({ profile }: { profile: Profile }) {
  const save = useSaveProfile()
  // The switch answers at once; the cache tells the rest of the app a moment later.
  const [sharing, setSharing] = useState(profile.shared_expenses)

  return (
    <Section title="Módulos">
      <Panel className="px-4 py-3">
        <CheckField
          label="Gastos compartidos del piso"
          hint="Reparte un gasto a partes iguales entre quienes vivís juntos: solo tu parte cuenta como gasto, y en Dinero ves lo que te deben, lo que debes y la lista de cosas del piso."
          checked={sharing}
          disabled={save.isPending}
          onChange={(event) => {
            setSharing(event.target.checked)
            save.mutate({ shared_expenses: event.target.checked })
          }}
        />
      </Panel>
    </Section>
  )
}

/** Your data is yours: download all of it as one file, or load a file into this account. */
function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const [replace, setReplace] = useState(false)
  const [busy, setBusy] = useState(false)
  const importBackup = $api.useMutation('post', '/api/import')

  async function download() {
    setBusy(true)
    const { data } = await api.GET('/api/export')
    setBusy(false)
    if (!data) {
      toast('No se ha podido descargar la copia.')
      return
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.href = url
    link.download = `enver-${today()}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0]
    event.target.value = ''
    if (!chosen) return
    let body
    try {
      body = JSON.parse(await chosen.text())
    } catch {
      toast('Ese archivo no es una copia de Enver.')
      return
    }
    importBackup.mutate(
      { body, params: { query: { replace } } },
      {
        onSuccess: () => toast('Copia cargada.'),
        onError: () =>
          toast('Ese archivo no es una copia de Enver válida. No se ha cambiado nada.'),
      },
    )
  }

  return (
    <Section title="Tus datos">
      <Panel className="grid gap-4 px-4 py-4">
        <p className="text-ink-soft">
          Todo lo que has apuntado cabe en un archivo. Sirve como copia de seguridad y para llevar
          tu cuenta a otra instalación de Enver.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void download()}>
            Descargar una copia
          </Button>
          <Button
            variant="outline"
            disabled={importBackup.isPending}
            onClick={() => file.current?.click()}
          >
            Cargar una copia…
          </Button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            aria-label="Archivo de copia"
            className="hidden"
            onChange={(event) => void upload(event)}
          />
        </div>
        <CheckField
          label="Vaciar la cuenta antes de cargar"
          hint="Sin marcar, la copia se añade a lo que ya tienes."
          checked={replace}
          onChange={(event) => setReplace(event.target.checked)}
        />
      </Panel>
    </Section>
  )
}
