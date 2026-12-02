// "Dime qué apunto": one sentence, typed or dictated with the keyboard's microphone, and the
// assistant writes it down (POST /api/assistant). Below the field, what it answered and, apart
// from its words, what the server really saved. When it asks instead, the next sentence is the
// answer to its question. It is only there when the installation has a model for it.
import { useState, type FormEvent } from 'react'

import { $api, type AssistantAnswer } from '../api/client'
import { statusOf } from '../api/errors'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Field'
import { accent } from './areas'
import { changeLine } from './changes'
import { useCurrency } from './session'

/** The longest sentence the API takes. */
const MAX_SENTENCE = 500

export function Assistant() {
  const status = $api.useQuery('get', '/api/assistant')
  const tell = $api.useMutation('post', '/api/assistant')
  const currency = useCurrency()
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState<AssistantAnswer | null>(null)
  /** Its question went stale (answered late, or twice): the sentence is said again, whole. */
  const [stale, setStale] = useState(false)

  if (!status.data?.enabled) return null
  const asked = answer?.conversation ?? null

  function submit(event: FormEvent) {
    event.preventDefault()
    const sentence = text.trim()
    if (!sentence || tell.isPending) return
    setStale(false)
    tell.mutate(
      { body: { text: sentence, conversation: asked } },
      {
        onSuccess: (told) => {
          setAnswer(told)
          setText('')
        },
        onError: (error) => {
          if (statusOf(error) !== 409) return
          setAnswer(null)
          setStale(true)
        },
      },
    )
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
        <Button type="submit" disabled={tell.isPending || !text.trim()}>
          {tell.isPending ? 'Enviando…' : 'Enviar'}
        </Button>
      </form>
      <output className="grid gap-2 empty:hidden">
        {stale && (
          <p className="text-sm text-danger">
            Esa pregunta ya no espera respuesta. Dilo otra vez, entero.
          </p>
        )}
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
