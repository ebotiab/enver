import { describe, expect, it } from 'vitest'

import { restLeft, skipRest, startSession, tickSet, type GuidedSession } from './guided'
import {
  adjustRest,
  agoText,
  DEFAULT_SHORTCUT,
  isAppleTouch,
  loadPhoneTimer,
  onPhone,
  phoneRestSeconds,
  phoneSlot,
  savePhoneTimer,
  shortcutName,
  shortcutUrl,
  timedSeconds,
} from './rest'

const NOW = 1_000_000

function resting(seconds: number): GuidedSession {
  return { ...startSession(1, '2026-12-04', NOW - 60_000), restEndsAt: NOW + seconds * 1000 }
}

describe('adjustRest', () => {
  it('moves the end of the rest, so the clock keeps counting it', () => {
    const longer = adjustRest(resting(40), 15, NOW)
    expect(longer.ended).toBe(false)
    expect(restLeft(longer.session, NOW)).toBe(55)
    const shorter = adjustRest(resting(40), -15, NOW)
    expect(restLeft(shorter.session, NOW)).toBe(25)
    // Later on, it counts from the new end.
    expect(restLeft(shorter.session, NOW + 10_000)).toBe(15)
  })

  it('ends a rest brought to zero or below, never leaving it negative', () => {
    for (const left of [15, 10, 1]) {
      const { session, ended } = adjustRest(resting(left), -15, NOW)
      expect(ended).toBe(true)
      expect(session.restEndsAt).toBeNull()
      expect(restLeft(session, NOW)).toBe(0)
    }
  })

  it('changes nothing without a rest', () => {
    const session = startSession(1, '2026-12-04', NOW)
    expect(adjustRest(session, 15, NOW)).toEqual({ session, ended: false })
  })

  it('never makes a rest longer than an hour', () => {
    let session = resting(3590)
    for (let tap = 0; tap < 4; tap++) session = adjustRest(session, 15, NOW).session
    expect(restLeft(session, NOW)).toBe(3600)
  })
})

describe('agoText', () => {
  it('says how long ago in a few letters', () => {
    expect(agoText(40_000)).toBe('hace 40 s')
    expect(agoText(125_000)).toBe('hace 2 min')
    expect(agoText(59 * 60_000)).toBe('hace 59 min')
    expect(agoText(2 * 3600_000 + 5)).toBe('hace 2 h')
    expect(agoText(-5)).toBe('hace 0 s')
  })
})

describe('timedSeconds', () => {
  it('reads the times a plan writes', () => {
    expect(timedSeconds('30 s')).toBe(30)
    expect(timedSeconds('45s')).toBe(45)
    expect(timedSeconds('40 seg')).toBe(40)
    expect(timedSeconds('20 segundos')).toBe(20)
    expect(timedSeconds('1 min')).toBe(60)
    expect(timedSeconds('2 min')).toBe(120)
    expect(timedSeconds('2 minutos')).toBe(120)
    expect(timedSeconds('1,5 min')).toBe(90)
    expect(timedSeconds('1:30')).toBe(90)
    expect(timedSeconds('0:45')).toBe(45)
    expect(timedSeconds('1 min 30 s')).toBe(90)
    expect(timedSeconds(' 30 S ')).toBe(30)
  })

  it('reads a time followed by words, such as each side', () => {
    expect(timedSeconds('30 s por lado')).toBe(30)
    expect(timedSeconds('1 min cada lado')).toBe(60)
    expect(timedSeconds('45s por pierna')).toBe(45)
    expect(timedSeconds('0:40 por lado')).toBe(40)
    expect(timedSeconds('30-45 s por lado')).toBeNull()
    expect(timedSeconds('10 por pierna')).toBeNull()
  })

  it('leaves out counts, ranges and nonsense', () => {
    const counts = ['8-10', '12', '10 por pierna', '', '30-45 s', '0 s', '1:75', 'al fallo']
    expect(counts.map(timedSeconds)).toEqual(counts.map(() => null))
  })
})

describe('isAppleTouch', () => {
  const iphone =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
  const mac =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
  const android =
    'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'

  it('tells an iPhone, and an iPad that says it is a Mac', () => {
    expect(isAppleTouch({ userAgent: iphone, maxTouchPoints: 5 })).toBe(true)
    expect(isAppleTouch({ userAgent: mac, platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
  })

  it('leaves out a Mac, Android and a desktop', () => {
    expect(isAppleTouch({ userAgent: mac, platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
    expect(isAppleTouch({ userAgent: android, maxTouchPoints: 5 })).toBe(false)
    expect(isAppleTouch({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)' })).toBe(false)
  })
})

describe('shortcutUrl', () => {
  it('runs the shortcut by name with the seconds as text', () => {
    expect(shortcutUrl('Descanso Enver', 90)).toBe(
      'shortcuts://run-shortcut?name=Descanso%20Enver&input=text&text=90',
    )
    expect(shortcutUrl('Mi & atajo', 59.6)).toBe(
      'shortcuts://run-shortcut?name=Mi%20%26%20atajo&input=text&text=60',
    )
  })
})

describe('the iPhone timer setting', () => {
  function memory(): Storage {
    const items = new Map<string, string>()
    return {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => void items.set(key, value),
      removeItem: (key) => void items.delete(key),
      clear: () => items.clear(),
      key: () => null,
      get length() {
        return items.size
      },
    }
  }

  it('is off by default, and keeps what is saved', () => {
    const storage = memory()
    expect(loadPhoneTimer(storage)).toEqual({ on: false, name: DEFAULT_SHORTCUT })
    savePhoneTimer(storage, { on: true, name: 'Mi descanso' })
    expect(loadPhoneTimer(storage)).toEqual({ on: true, name: 'Mi descanso' })
  })

  it('is off where there is no storage or what is kept is unreadable', () => {
    expect(loadPhoneTimer(null)).toEqual({ on: false, name: DEFAULT_SHORTCUT })
    const storage = memory()
    storage.setItem('enver:temporizador-iphone', '{nope')
    expect(loadPhoneTimer(storage).on).toBe(false)
    storage.setItem('enver:temporizador-iphone', '{"on":"yes"}')
    expect(loadPhoneTimer(storage).on).toBe(false)
  })

  it('runs the default name when the name is left empty', () => {
    expect(shortcutName({ on: true, name: '  ' })).toBe(DEFAULT_SHORTCUT)
    expect(shortcutName({ on: true, name: ' Mío ' })).toBe('Mío')
  })
})

describe('the whole rest, for the ring', () => {
  it('starts as the planned rest and moves with − and +', () => {
    const exercise = {
      name: 'Plancha',
      sets: 3,
      reps: '30 s',
      load: '',
      rest_seconds: 45,
      notes: '',
    }
    const ticked = tickSet(startSession(1, '2026-12-04', NOW), [exercise], 0, 1, NOW)
    expect(ticked.restSpan).toBe(45)
    const longer = adjustRest(ticked, 15, NOW + 5_000).session
    expect(longer.restSpan).toBe(60)
    const shorter = adjustRest(longer, -15, NOW + 5_000).session
    expect(shorter.restSpan).toBe(45)
    expect(adjustRest(shorter, -60, NOW).session.restSpan).toBeUndefined()
  })
})

describe('the iPhone timer from the rest', () => {
  const plank = { name: 'Plancha', sets: 3, reps: '30 s', load: '', rest_seconds: 45, notes: '' }
  const ticked = () => tickSet(startSession(1, '2026-12-04', NOW), [plank], 0, 1, NOW)

  it('offers what is left of the rest, in whole seconds', () => {
    expect(phoneRestSeconds(ticked(), NOW)).toBe(45)
    expect(phoneRestSeconds(ticked(), NOW + 10_400)).toBe(35)
  })

  it('offers nothing without a rest, once it is on the phone or under a second', () => {
    expect(phoneRestSeconds(startSession(1, '2026-12-04', NOW), NOW)).toBeNull()
    expect(phoneRestSeconds(onPhone(ticked()), NOW)).toBeNull()
    expect(phoneRestSeconds(ticked(), NOW + 45_000)).toBeNull()
    expect(phoneRestSeconds(ticked(), NOW + 60_000)).toBeNull()
  })

  it('stays on the phone when the rest moves, and the next rest starts off it', () => {
    const sent = onPhone(ticked())
    expect(adjustRest(sent, 15, NOW).session.restOnPhone).toBe(true)
    const next = tickSet(sent, [plank], 0, 2, NOW + 60_000)
    expect(next.restOnPhone).toBeUndefined()
    expect(phoneRestSeconds(next, NOW + 60_000)).toBe(45)
    expect(skipRest(sent).restOnPhone).toBeUndefined()
    expect(onPhone(startSession(1, '2026-12-04', NOW)).restOnPhone).toBeUndefined()
  })
})

describe('the place of the iPhone timer in the rest', () => {
  const plank = { name: 'Plancha', sets: 3, reps: '30 s', load: '', rest_seconds: 45, notes: '' }
  const ticked = () => tickSet(startSession(1, '2026-12-08', NOW), [plank], 0, 1, NOW)

  it('offers it, then stays done for the rest of that rest, also after moving it', () => {
    expect(phoneSlot(ticked(), NOW)).toBe('offer')
    const tapped = onPhone(ticked(), true)
    expect(phoneSlot(tapped, NOW)).toBe('done')
    expect(phoneSlot(adjustRest(tapped, 15, NOW).session, NOW)).toBe('done')
    expect(phoneRestSeconds(tapped, NOW)).toBeNull()
  })

  it('has no place in a rest the tick started on the phone, nor without a rest', () => {
    expect(phoneSlot(onPhone(ticked()), NOW)).toBeNull()
    expect(phoneSlot(startSession(1, '2026-12-08', NOW), NOW)).toBeNull()
  })

  it('is offered again in the next rest', () => {
    const tapped = onPhone(ticked(), true)
    expect(phoneSlot(tickSet(tapped, [plank], 0, 2, NOW + 60_000), NOW + 60_000)).toBe('offer')
    expect(skipRest(tapped).restPhoneButton).toBeUndefined()
  })
})
