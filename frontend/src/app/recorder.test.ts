import { expect, test } from 'vitest'

import { pickType, toBase64 } from './recorder'

test('records AAC in MP4 where the device has it (an iPhone), Opus in WebM elsewhere', () => {
  expect(pickType(() => true)).toBe('audio/mp4;codecs=mp4a.40.2')
  expect(pickType((type) => type.startsWith('audio/mp4'))).toBe('audio/mp4;codecs=mp4a.40.2')
  expect(pickType((type) => type.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus')
  expect(pickType((type) => type === 'audio/webm')).toBe('audio/webm')
  // MP4 with whatever the device puts in it comes last: the least common thing to be handed.
  expect(pickType((type) => type === 'audio/mp4' || type === 'audio/webm')).toBe('audio/webm')
  expect(pickType((type) => type === 'audio/mp4')).toBe('audio/mp4')
})

test('a device that records none of them has no microphone here', () => {
  expect(pickType(() => false)).toBeNull()
})

test('bytes become base64, whatever they are and however many', () => {
  expect(toBase64(new Uint8Array([]))).toBe('')
  expect(toBase64(new TextEncoder().encode('voz'))).toBe('dm96')
  expect(toBase64(new Uint8Array([0, 255, 254, 1]))).toBe('AP/+AQ==')
  // Longer than one piece: half a minute of sound is hundreds of thousands of bytes.
  const long = new Uint8Array(100_000).map((_, index) => index % 251)
  const back = Uint8Array.from(atob(toBase64(long)), (char) => char.charCodeAt(0))
  expect(back).toEqual(long)
})
