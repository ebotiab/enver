import { Component, type ErrorInfo, type ReactNode } from 'react'

import { queryClient } from '../api/client'
import { discard } from '../offline/device'
import { Button } from '../ui/Button'

/** What the app last did by itself about a screen that failed, and when. */
const RECOVERY = 'enver:recovery'
/** A failure this soon after a recovery is the same failure, not a new one. */
const SOON_MS = 60_000

type Recovery = { step: 'reloaded' | 'discarded'; at: number }

function lastRecovery(): Recovery | null {
  try {
    const recovery = JSON.parse(sessionStorage.getItem(RECOVERY) ?? 'null') as Recovery | null
    return recovery && Date.now() - recovery.at < SOON_MS ? recovery : null
  } catch {
    return null
  }
}

/**
 * The last resort when a screen fails to draw. It tries, in order and each only once: loading
 * the app again; then erasing the copy of the data kept on the device (src/offline/), in case
 * the app can no longer read it, which would otherwise fail again on every start, with or
 * without a connection; then it says so and stops. The person stays signed in throughout.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch(error: Error, _info: ErrorInfo) {
    // React keeps an error it handed to a boundary to itself: report it like any other
    // (src/telemetry.ts listens for these).
    reportError(error)
    const last = lastRecovery()
    if (last?.step === 'discarded') return
    const step = last ? 'discarded' : 'reloaded'
    sessionStorage.setItem(RECOVERY, JSON.stringify({ step, at: Date.now() } satisfies Recovery))
    const ready = step === 'discarded' ? discard(queryClient) : Promise.resolve()
    void ready.finally(() => location.reload())
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-6 py-10">
        <p role="alert">Algo ha fallado al mostrar esta pantalla.</p>
        <Button onClick={() => location.reload()}>Volver a cargar</Button>
      </main>
    )
  }
}
