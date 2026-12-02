import { onlineManager, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, WifiOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'

import { dismiss, flush, useOutbox, useWaiting } from '../offline/outbox'

const NAMES = new Intl.ListFormat('es', { type: 'conjunction' })

/**
 * What the person needs to know about the connection, at the top of every screen:
 *
 * - That there is none: what is on screen is the last the device saw, and only ticks can be
 *   made (they wait to be sent). Whether there is one is what the last request found
 *   (src/api/client.ts), not what the phone claims.
 * - How many ticks wait to be sent, from the moment one could not be sent until all of them
 *   were. With a connection a tick is sent at once and nothing is said.
 * - Which ticks the server refused, by name, until the person has read it.
 */
export function OfflineNotice() {
  const queryClient = useQueryClient()
  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  )
  const { refused } = useOutbox()
  const waiting = useWaiting()
  if (online && waiting === 0 && refused.length === 0) return null

  function retry() {
    void flush()
    void queryClient.refetchQueries({ type: 'active' })
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-2 px-4 pt-3 sm:px-6 lg:px-10 lg:pt-6">
      {(!online || waiting > 0) && (
        // An <output> is a status: a screen reader says it when it appears.
        <output className="flex items-center gap-3 rounded-xl border border-line bg-surface py-1 pr-1 pl-3 text-sm text-ink-soft">
          <WifiOff className="size-5 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 py-1.5">
            {!online && (
              <>
                <span className="font-medium text-ink">Sin conexión.</span> Ves lo último guardado
                en este dispositivo.{' '}
              </>
            )}
            {waiting > 0 && (
              <span className="font-medium text-ink">
                {waiting === 1 ? '1 cambio por enviar.' : `${waiting} cambios por enviar.`}
              </span>
            )}
          </p>
          <button
            type="button"
            onClick={retry}
            className="min-h-10 shrink-0 rounded-lg px-3 font-medium text-ink hover:bg-paper"
          >
            Reintentar
          </button>
        </output>
      )}
      {refused.length > 0 && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-xl border border-danger bg-surface py-1 pr-1 pl-3 text-sm"
        >
          <CircleAlert className="size-5 shrink-0 text-danger" aria-hidden />
          <p className="min-w-0 flex-1 py-1.5">
            {refused.length === 1
              ? 'No se ha podido guardar: '
              : `No se han podido guardar ${refused.length} cambios: `}
            {NAMES.format(refused.map((change) => `«${change.label}»`))}.
          </p>
          <button
            type="button"
            onClick={dismiss}
            className="min-h-10 shrink-0 rounded-lg px-3 font-medium text-ink hover:bg-paper"
          >
            Entendido
          </button>
        </div>
      )}
    </div>
  )
}
