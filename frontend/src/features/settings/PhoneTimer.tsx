// The iPhone's own timer for the rest between sets: a web app cannot ring in the background, the
// Clock app's timer can, and a shortcut of the Shortcuts app starts it with the seconds it is given.
// A setting of this device, kept in its storage (training/rest.ts): only offered on an iPhone or an
// iPad, off until turned on. The guide is three steps of one sentence each, read standing up.
import { useState } from 'react'

import { deviceStorage } from '../training/guided'
import {
  DEFAULT_SHORTCUT,
  isAppleTouch,
  loadPhoneTimer,
  savePhoneTimer,
  shortcutName,
  shortcutUrl,
  type PhoneTimer as Setting,
} from '../training/rest'
import { openApp } from '../../lib/openApp'
import { Button } from '../../ui/Button'
import { CheckField, TextField } from '../../ui/Field'
import { Panel, Section } from '../../ui/Page'

/** What «Probar» starts: a short timer, to hear it ring soon. */
const TRY_SECONDS = 15

export function PhoneTimer() {
  const [apple] = useState(() => isAppleTouch(navigator))
  const [setting, setSetting] = useState<Setting>(() => loadPhoneTimer(deviceStorage()))
  if (!apple) return null

  function update(next: Setting) {
    setSetting(next)
    savePhoneTimer(deviceStorage(), next)
  }
  const name = shortcutName(setting)
  const steps = [
    <>
      En la app Atajos, crea un atajo con la acción <b>Iniciar temporizador</b>.
    </>,
    <>
      En la duración, elige <b>Entrada del atajo</b> y pon la unidad en <b>segundos</b>.
    </>,
    <>
      Llámalo <b className="[overflow-wrap:anywhere]">{name}</b> y pulsa Probar.
    </>,
  ]

  return (
    <Section title="Temporizador del iPhone">
      <Panel className="grid gap-4 px-4 py-3">
        <CheckField
          label="Usar el temporizador del iPhone"
          hint="Cada serie abre Atajos; vuelve a Enver con un toque arriba a la izquierda. Apagado, Enver avisa sola si el iPhone no está en silencio."
          checked={setting.on}
          onChange={(event) => update({ ...setting, on: event.target.checked })}
        />
        {setting.on && (
          <>
            <ol aria-label="Cómo crear el atajo" className="grid gap-3">
              {steps.map((step, place) => (
                <li key={place} className="grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-3">
                  <span
                    aria-hidden
                    className="flex size-8 items-center justify-center rounded-full bg-accent text-base font-semibold text-on-accent"
                  >
                    {place + 1}
                  </span>
                  <p className="pt-1">{step}</p>
                </li>
              ))}
            </ol>
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
              <TextField
                label="Nombre del atajo"
                value={setting.name}
                placeholder={DEFAULT_SHORTCUT}
                autoCapitalize="sentences"
                onChange={(event) => update({ ...setting, name: event.target.value })}
              />
              <Button onClick={() => openApp(shortcutUrl(name, TRY_SECONDS))}>Probar</Button>
            </div>
            <p className="text-sm text-ink-soft">
              «−15 s», «+15 s» y «Saltar» no cambian el temporizador del Reloj.
            </p>
          </>
        )}
      </Panel>
    </Section>
  )
}
