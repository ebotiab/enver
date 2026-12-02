// The day drawn as a transit line: one stop per event and meal, each a ring in its area's
// colour. Stops already behind are filled in, and a marker shows where "now" is.
import { Link } from 'react-router'

import { accent, area } from '../../app/areas'
import { cx } from '../../lib/cx'
import type { Stop } from './stops'

type Props = {
  stops: Stop[]
  /** Where the "now" marker goes (`stopsBehind`): the timed stops before it are over. */
  behind: number
  /** The current time, `HH:MM`. */
  now: string
}

const ROW = 'relative grid grid-cols-[4.75rem_1.5rem_minmax(0,1fr)] items-start gap-x-2'

export function DayLine({ stops, behind, now }: Props) {
  return (
    <ol className="relative before:absolute before:top-3 before:bottom-3 before:left-[calc(6rem-1.5px)] before:w-[3px] before:rounded-full before:bg-line">
      {stops.map((stop, index) => {
        const past = stop.time !== null && index < behind
        return (
          <li key={stop.key} style={accent(stop.area)}>
            {index === behind && behind > 0 && <Now time={now} />}
            <Link to={area(stop.area).path} className={cx(ROW, 'group py-2.5')}>
              <span
                className={cx(
                  'pt-0.5 text-right text-sm',
                  past ? 'text-ink-faint' : 'text-ink-soft',
                )}
              >
                {stop.label}
              </span>
              <span
                aria-hidden
                className={cx(
                  'z-10 mt-1 size-4 justify-self-center rounded-full border-[3px] border-accent',
                  past ? 'bg-accent' : 'bg-paper',
                )}
              />
              <span>
                <span
                  className={cx('block font-medium group-hover:underline', past && 'text-ink-soft')}
                >
                  {stop.title}
                </span>
                {stop.detail && <span className="block text-sm text-ink-soft">{stop.detail}</span>}
              </span>
            </Link>
          </li>
        )
      })}
      {behind > 0 && behind === stops.length && (
        <li>
          <Now time={now} />
        </li>
      )}
    </ol>
  )
}

function Now({ time }: { time: string }) {
  return (
    <div className={cx(ROW, 'py-1')} aria-label={`Ahora son las ${time}`}>
      <span className="text-right text-sm font-semibold">{time}</span>
      <span aria-hidden className="z-10 mt-2 h-[3px] w-5 justify-self-center rounded-full bg-ink" />
      <span className="text-sm font-semibold">Ahora</span>
    </div>
  )
}
