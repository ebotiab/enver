import { useToast } from './toast'

export function Toaster() {
  const message = useToast()
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-8"
    >
      {message && (
        <p className="animate-sheet rounded-full bg-ink px-4 py-2 text-sm text-paper">{message}</p>
      )}
    </div>
  )
}
