import { useCallback, useEffect, useRef } from 'react'

/**
 * A short sound, and a buzz where the phone has one, to call someone whose eyes and hands are
 * elsewhere. Browsers only let a page play sound after a tap: call `prepare` inside the tap that
 * starts what will ring later (a timer), and `ring` when it is time. Where the browser has no
 * sound, or refuses, nothing happens: what is on screen must say it too.
 */
export function useChime(): { prepare: () => void; ring: () => void } {
  const context = useRef<AudioContext | null>(null)

  useEffect(
    () => () => {
      void context.current?.close().catch(() => undefined)
      context.current = null
    },
    [],
  )

  const prepare = useCallback(() => {
    try {
      context.current ??= new AudioContext()
      void context.current.resume().catch(() => undefined)
    } catch {
      // No sound in this browser: the screen says it.
    }
  }, [])

  const ring = useCallback(() => {
    try {
      navigator.vibrate?.([300, 150, 300])
    } catch {
      // Not allowed here.
    }
    const audio = context.current
    if (!audio) return
    try {
      // A phone may have put the sound to sleep meanwhile (a call, the page in the background).
      void audio.resume().catch(() => undefined)
      // Three short notes, quiet at both ends so that they do not click.
      for (const [index, pitch] of [880, 880, 1175].entries()) {
        const from = audio.currentTime + index * 0.35
        const note = audio.createOscillator()
        const volume = audio.createGain()
        note.frequency.value = pitch
        volume.gain.setValueAtTime(0, from)
        volume.gain.linearRampToValueAtTime(0.4, from + 0.03)
        volume.gain.linearRampToValueAtTime(0, from + 0.28)
        note.connect(volume).connect(audio.destination)
        note.start(from)
        note.stop(from + 0.3)
      }
    } catch {
      // The sound failed: the screen says it.
    }
  }, [])

  return { prepare, ring }
}
