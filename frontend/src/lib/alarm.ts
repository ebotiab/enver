// The alarm at the end of a timer: a short beep and a vibration, each only where the device has
// it. Browsers only let a page make sound after a tap, so `primeAlarm` is called from one (the tap
// that starts the timer) and `ringAlarm` later. Anything missing or refused is skipped quietly.

let audio: AudioContext | null = null

/** Call from a tap: readies the sound for later. */
export function primeAlarm() {
  try {
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume().catch(() => undefined)
  } catch {
    audio = null
  }
}

/**
 * Three short beeps and a vibration, whichever the device can do. `rounds` repeats them, a moment
 * apart, for an end that should not be missed (the rest between sets rings three rounds).
 */
export function ringAlarm(rounds = 1) {
  const times = Math.max(1, Math.floor(rounds))
  try {
    const pattern = [300, 150, 300, 150, 300]
    navigator.vibrate?.(
      Array.from({ length: times }, (_, round) =>
        round === 0 ? pattern : [500, ...pattern],
      ).flat(),
    )
  } catch {
    // No vibration: the sound and the screen still say it.
  }
  try {
    if (!audio) return
    const start = audio.currentTime
    const beeps = Array.from({ length: times }, (_, round) =>
      [0, 0.35, 0.7].map((offset) => ({ offset: round * 1.5 + offset, high: round % 2 === 1 })),
    ).flat()
    for (const { offset, high } of beeps) {
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.value = high ? 1175 : 880
      volume.gain.setValueAtTime(0.25, start + offset)
      volume.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.25)
      tone.connect(volume).connect(audio.destination)
      tone.start(start + offset)
      tone.stop(start + offset + 0.25)
    }
  } catch {
    // No sound: the vibration and the screen still say it.
  }
}
