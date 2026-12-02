// The microphone: records what a person says, for the assistant to hear (POST /api/assistant).
// The browser's own recorder does it (`MediaRecorder`), in a format the device records: AAC in
// MP4 on an iPhone and wherever the browser has that encoder, Opus in WebM elsewhere. Nothing
// here stores the recording: it is handed to whoever asked for it, once.

/** What `MediaRecorder` is asked for, in order of preference: the first one the device records. */
const TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']

/** Plenty for speech, and a recording of half a minute stays around a hundred kilobytes. */
const BITS_PER_SECOND = 32_000

/** The longest recording, in seconds: a sentence, not a speech. It stops by itself then. */
export const MAX_SECONDS = 30

export type Recorded = {
  /** The recording, in base64; empty when nothing was recorded (a tap too short). */
  data: string
  /** Its type, as the recorder names it. */
  media_type: string
}

export type Recording = {
  /**
   * What was recorded, once it ends: when `stop` is called, or by itself (the microphone went
   * away: a call, headphones taken off). It rejects when the recorder fails.
   */
  ended: Promise<Recorded>
  /** Stops; `ended` then gives what was recorded. */
  stop: () => void
  /** Stops and lets the microphone go; what was recorded is of no use to anyone. */
  cancel: () => void
}

/** The first of the formats this device records, or null when it records none of them. */
export function pickType(isSupported: (type: string) => boolean): string | null {
  return TYPES.find((type) => isSupported(type)) ?? null
}

/** Bytes as base64, a piece at a time: a recording is too long for one call's arguments. */
export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000))
  }
  return btoa(binary)
}

function recorderType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  return pickType((type) => MediaRecorder.isTypeSupported(type))
}

/** Whether this browser can record at all: without it, there is no microphone button. */
export function canRecord(): boolean {
  return typeof navigator.mediaDevices?.getUserMedia === 'function' && recorderType() !== null
}

/**
 * Asks for the microphone and starts recording. It rejects when the person, or the device, says
 * no (`NotAllowedError`), or when there is no microphone.
 */
export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  let held = true
  // Once, whichever way the recording ends.
  const release = () => {
    if (held) stream.getTracks().forEach((track) => track.stop())
    held = false
  }
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, {
      mimeType: recorderType() ?? undefined,
      audioBitsPerSecond: BITS_PER_SECOND,
    })
  } catch (error) {
    release()
    throw error
  }
  const pieces: Blob[] = []
  recorder.addEventListener('dataavailable', (event) => {
    if (event.data.size > 0) pieces.push(event.data)
  })
  // Listened to from the start: a recorder also stops by itself, when its microphone ends.
  const ended = new Promise<Recorded>((resolve, reject) => {
    recorder.addEventListener('stop', () => {
      release()
      const type = recorder.mimeType || pieces[0]?.type || 'audio/mp4'
      new Blob(pieces)
        .arrayBuffer()
        .then((buffer) => resolve({ data: toBase64(new Uint8Array(buffer)), media_type: type }))
        .catch(reject)
    })
    recorder.addEventListener('error', () => {
      release()
      reject(new Error('The recorder failed.'))
    })
  })
  // Nobody may be waiting for it (a recording thrown away): that is not an error to report.
  ended.catch(() => {})
  recorder.start()
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop()
  }

  return {
    ended,
    stop,
    cancel: () => {
      stop()
      release()
    },
  }
}
