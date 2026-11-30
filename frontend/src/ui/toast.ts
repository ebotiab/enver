// One short message at the bottom of the screen, for things that happen outside the form in
// front of the person (a save that failed, a copy that worked). `Toaster` shows it.
import { useSyncExternalStore } from 'react'

let message: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function toast(text: string, milliseconds = 4000): void {
  message = text
  clearTimeout(timer)
  timer = setTimeout(() => {
    message = null
    emit()
  }, milliseconds)
  emit()
}

export function useToast(): string | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => message,
  )
}
