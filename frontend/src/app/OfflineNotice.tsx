import { onlineManager, useQueryClient } from '@tanstack/react-query'
import { WifiOff } from 'lucide-react'
import { useSyncExternalStore } from 'react'

/**
 * Says that there is no connection: what is on screen is the last the device saw, and nothing
 * can be saved. Whether there is one is what the last request found (src/api/client.ts), not
 * what the phone claims.
 */
export function OfflineNotice() {
  const queryClient = useQueryClient()
  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline(),
  )
  if (online) return null
  return (
    <div className="mx-auto max-w-5xl px-4 pt-3 sm:px-6 lg:px-10 lg:pt-6">
      {/* An <output> is a status: a screen reader says it when it appears. */}
      <output className="flex items-center gap-3 rounded-xl border border-line bg-surface py-1 pr-1 pl-3 text-sm text-ink-soft">
        <WifiOff className="size-5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 py-1.5">
          <span className="font-medium text-ink">Sin conexión.</span> Ves lo último guardado en este
          dispositivo.
        </p>
        <button
          type="button"
          onClick={() => void queryClient.refetchQueries({ type: 'active' })}
          className="min-h-10 shrink-0 rounded-lg px-3 font-medium text-ink hover:bg-paper"
        >
          Reintentar
        </button>
      </output>
    </div>
  )
}
