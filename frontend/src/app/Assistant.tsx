// "Dime qué apunto": one sentence, typed or said, and the assistant writes it down
// (POST /api/assistant). Below the field, what it understood of a recording, what it answered
// and, apart from its words, what the server really saved. When it asks instead, the next
// sentence is the answer to its question. It is only there when the installation has a model
// for it, and its microphone only when that model listens and this browser records.
//
// The microphone is on only between a tap on it and the next one (or half a minute), and only
// while the sheet is open: a recording that the person cannot see being made is never made, and
// never sent.
import { Mic, Square } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { $api, type AssistantAnswer } from '../api/client'
import { statusOf } from '../api/errors'
import { cx } from '../lib/cx'
import { Button, IconButton } from '../ui/Button'
import { TextField } from '../ui/Field'
import { accent } from './areas'
import { changeLine } from './changes'
import { canRecord, MAX_SECONDS, startRecording, type Recorded, type Recording } from './recorder'
import { useCurrency } from './session'

/** The longest sentence the API takes. */
const MAX_SENTENCE = 500

const NO_PERMISSION = 'Sin permiso para el micrófono. Puedes escribirlo, o dictarlo con el teclado.'
const NO_RECORDING = 'No se ha podido grabar. Puedes escribirlo.'

/**
 * Where the microphone is: asked for (`starting`), on (`recording`), or being turned into what
 * to send (`stopping`). The button only does something from `idle` and from `recording`.
 */
type Phase = 'idle' | 'starting' | 'recording' | 'stopping'

export function Assistant() {
  const status = $api.useQuery('get', '/api/assistant')
  // Nothing of a sentence stays in the cache once it is answered and the sheet is closed.
  const tell = $api.useMutation('post', '/api/assistant', { gcTime: 0 })
  const currency = useCurrency()
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null)
  /** Something to tell the person that is not the assistant's answer. */
  const [notice, setNotice] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('idle')
  // What the handlers of a recording read when it ends, whenever that is: the state of now,
  // not that of the render in which it began.
  const now = useRef({ phase, live: null as Recording | null, timer: 0, mounted: true })
  const asked = answer?.conversation ?? null

  function move(next: Phase) {
    now.current.phase = next
    setPhase(next)
  }

  // Closing the sheet throws away a recording, lets the microphone go and sends nothing.
  useEffect(() => {
    const current = now.current
    current.mounted = true
    return () => {
      current.mounted = false
      window.clearTimeout(current.timer)
      current.live?.cancel()
      current.live = null
    }
  }, [])

  if (!status.data?.enabled) return null
  const listens = status.data.voice && canRecord()
  const busy = tell.isPending || phase !== 'idle'

  function send(said: { text: string } | { audio: Recorded }) {
    setNotice(null)
    tell.mutate(
      // The question on screen cannot change while a recording is made: nothing is sent then.
      { body: { ...said, conversation: asked } },
      {
        onSuccess: (told) => {
          if ('text' in said) setText('')
          // A recording without words ran nothing: what was on screen (a question that still
          // waits) stays, and its words are a notice.
          if (told.heard === '') setNotice(told.reply)
          else setAnswer(told)
        },
        onError: (error) => {
          if (statusOf(error) !== 409) return
          setAnswer(null)
          setNotice('Esa pregunta ya no espera respuesta. Dilo otra vez, entero.')
        },
        // The request is over: it need not be kept, with what it carried, any longer.
        onSettled: () => tell.reset(),
      },
    )
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const sentence = text.trim()
    if (sentence && !busy) send({ text: sentence })
  }

  async function record() {
    if (now.current.phase !== 'idle') return
    setNotice(null)
    move('starting')
    let started: Recording
    try {
      started = await startRecording()
    } catch (error) {
      if (!now.current.mounted) return
      const denied = error instanceof DOMException && error.name === 'NotAllowedError'
      setNotice(denied ? NO_PERMISSION : NO_RECORDING)
      move('idle')
      return
    }
    // The sheet was closed while the microphone was being asked for: nobody is there for it.
    if (!now.current.mounted) return started.cancel()
    now.current.live = started
    now.current.timer = window.setTimeout(() => started.stop(), MAX_SECONDS * 1000)
    move('recording')
    // It ends when stopped (a tap, the half minute) or by itself, if the microphone goes away.
    started.ended.then(
      (recorded) => finish(started, recorded),
      () => finish(started, null),
    )
  }

  function finish(ended: Recording, recorded: Recorded | null) {
    // Thrown away meanwhile (the sheet was closed): what it recorded goes nowhere.
    if (now.current.live !== ended) return
    window.clearTimeout(now.current.timer)
    now.current.live = null
    move('idle')
    if (recorded?.data) send({ audio: recorded })
    else setNotice(NO_RECORDING)
  }

  function stop() {
    if (now.current.phase !== 'recording') return
    move('stopping')
    now.current.live?.stop()
  }

  return (
    <section aria-label="Asistente" className="mb-5 grid gap-3 border-b border-line pb-5">
      <form onSubmit={submit} className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            label="Dime qué apunto"
            hint={asked ? 'responde a la pregunta' : undefined}
            placeholder={asked ? '' : '12 euros en la frutería'}
            maxLength={MAX_SENTENCE}
            enterKeyHint="send"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        {listens && (
          <IconButton
            label={phase === 'recording' ? 'Parar y enviar' : 'Decirlo'}
            aria-pressed={phase === 'recording'}
            disabled={tell.isPending || phase === 'starting' || phase === 'stopping'}
            onClick={() => (phase === 'recording' ? stop() : void record())}
            className={cx(
              'size-11 border border-line',
              phase === 'recording' && 'border-danger bg-danger/10 text-danger',
            )}
          >
            {phase === 'recording' ? (
              <Square className="size-4 fill-current" aria-hidden />
            ) : (
              <Mic className="size-5" aria-hidden />
            )}
          </IconButton>
        )}
        <Button type="submit" disabled={busy || !text.trim()}>
          {tell.isPending ? 'Enviando…' : 'Enviar'}
        </Button>
      </form>
      <output className="grid gap-2 empty:hidden">
        {phase === 'recording' && (
          <p className="text-sm text-ink-soft">Grabando… Toca el cuadrado al acabar.</p>
        )}
        {notice && <p className="text-sm text-danger">{notice}</p>}
        {answer?.heard && <p className="text-sm text-ink-soft">He entendido: «{answer.heard}»</p>}
        {answer && <p className="text-ink">{answer.reply}</p>}
        {answer && answer.changes.length > 0 && (
          <ul aria-label="Apuntado" className="grid gap-1.5">
            {answer.changes.map((change, index) => {
              const line = changeLine(change, currency)
              return (
                // oxlint-disable-next-line react/no-array-index-key -- a list that never reorders
                <li key={index} style={accent(line.area)} className="flex items-baseline gap-2">
                  <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-sm font-medium text-accent">
                    {line.kind}
                  </span>
                  <span className="min-w-0 text-ink-soft">{line.text}</span>
                </li>
              )
            })}
          </ul>
        )}
      </output>
    </section>
  )
}
