// Modo cocina: a recipe to cook from, with the phone propped up and the hands busy. Big text, one
// step at a time, big buttons, the screen kept on, and a timer wherever a step says minutes.
import { useEffect, useState } from 'react'

import { $api, type Ingredient, type Meal, type Recipe } from '../../api/client'
import { formatWeekday } from '../../lib/dates'
import { formatCountdown, secondsLeft } from '../../lib/countdown'
import { formatNumber } from '../../lib/money'
import { Button } from '../../ui/Button'
import { CheckField } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { formatAmount } from './amounts'
import { stepMinutes } from './cooking'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { stepsOf } from './recipes'
import { atHome, stretchAmount } from './stretch'
import { SLOT_LABELS } from './slots'
import { useWakeLock } from '../../ui/useWakeLock'

type Props = {
  recipe: Recipe
  /** How many servings the amounts are for: the planned meal's, or the ones chosen to read it. */
  servings: number
  /**
   * The planned meal being cooked. Without one (a recipe opened from the list of recipes) the
   * last step just ends: there is no meal to mark as prepared.
   */
  meal?: Meal
  /** Later meals of the same recipe still to prepare: a pot cooked for several days feeds them. */
  following?: Meal[]
  onBack: () => void
  /** Marked as prepared at the end: offer to take what they used from the pantry. */
  onPrepared?: (meals: Meal[]) => void
  onDone: () => void
}

/** Page 0 lists the ingredients, then one page per step, then the last one offers to finish. */
export function CookingMode({
  recipe,
  servings,
  meal,
  following = [],
  onBack,
  onPrepared = () => {},
  onDone,
}: Props) {
  useWakeLock()
  const steps = stepsOf(recipe.steps)
  const last = steps.length + 1
  const [page, setPage] = useState(0)
  // When each running timer ends, by step and position in the step. Real time, not a count of
  // ticks: a phone that slept in the background still shows what is left.
  const [timers, setTimers] = useState<Record<string, number>>({})
  const [now, setNow] = useState(() => Date.now())

  const running = Object.keys(timers).length > 0
  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    const interval = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [running])

  function start(key: string, minutes: number) {
    const started = Date.now()
    setNow(started)
    setTimers((current) => ({ ...current, [key]: started + minutes * 60_000 }))
  }
  function remove(key: string) {
    setTimers(({ [key]: _gone, ...rest }) => rest)
  }

  const forWhom = `Para ${formatNumber(servings)} ${servings === 1 ? 'ración' : 'raciones'}`
  const stepIndex = page - 1
  const step = page >= 1 && page <= steps.length ? steps[stepIndex] : undefined

  return (
    <div className="grid gap-5 text-lg">
      {page === 0 && (
        <section className="grid gap-3">
          <p className="flex items-center gap-3 text-ink-soft">
            <FoodEmoji
              emoji={recipeEmoji(recipe)}
              className="size-14 rounded-2xl bg-accent-soft text-3xl"
            />
            {recipe.minutes ? `${forWhom}, ${recipe.minutes} min` : forWhom}
          </p>
          <h3 className="text-2xl font-semibold">Ingredientes</h3>
          {(recipe.ingredients ?? []).length === 0 ? (
            <p className="text-ink-soft">Esta receta no tiene ingredientes apuntados.</p>
          ) : (
            <Panel>
              <ul className="divide-y divide-line">
                {(recipe.ingredients ?? []).map((ingredient, index) => (
                  // Nothing else identifies an ingredient: the same name can appear twice.
                  // oxlint-disable-next-line react/no-array-index-key
                  <li key={index} className="flex justify-between gap-3 px-4 py-3">
                    <span>{ingredient.name}</span>
                    <span className="whitespace-nowrap text-ink-soft">
                      {ingredient.quantity == null
                        ? 'al gusto'
                        : formatAmount(ingredient.quantity * servings, ingredient.unit)}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {(recipe.stretch ?? []).length > 0 && <Stretch items={recipe.stretch ?? []} />}
          {steps.length === 0 && (
            <p className="text-ink-soft">Esta receta no tiene pasos apuntados.</p>
          )}
          {recipe.notes && <p className="whitespace-pre-line text-ink-soft">{recipe.notes}</p>}
        </section>
      )}

      {step !== undefined && (
        <section className="grid gap-4">
          <h3 className="text-sm font-semibold tracking-wide text-accent uppercase">
            Paso {page} de {steps.length}
          </h3>
          {/* The step exactly as written: this view never adds an amount of its own. */}
          <p className="text-2xl leading-snug">{step}</p>
          {stepMinutes(step).map((minutes, position) => {
            const key = `${stepIndex}-${position}`
            return (
              <StepTimer
                key={key}
                minutes={minutes}
                endsAt={timers[key]}
                now={now}
                onStart={() => start(key, minutes)}
                onRemove={() => remove(key)}
              />
            )
          })}
        </section>
      )}

      {page === last && meal && (
        <Finish
          meal={meal}
          following={following}
          onPrepared={onPrepared}
          onDone={onDone}
          onBack={() => setPage(last - 1)}
        />
      )}

      {page < last && (
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="outline"
            className="min-h-14 text-lg"
            onClick={() => (page === 0 ? onBack() : setPage(page - 1))}
          >
            {page === 0 ? 'Volver' : 'Anterior'}
          </Button>
          <Button
            className="min-h-14 text-lg"
            // With no meal to mark, the last step is the end.
            onClick={() => (page === last - 1 && !meal ? onDone() : setPage(page + 1))}
          >
            {page === last - 1 ? 'Terminar' : 'Siguiente'}
          </Button>
        </div>
      )}

      {/* Timers keep running while another step is on screen. */}
      {running && step === undefined && <RunningTimers timers={timers} now={now} />}
    </div>
  )
}

function StepTimer({
  minutes,
  endsAt,
  now,
  onStart,
  onRemove,
}: {
  minutes: number
  endsAt: number | undefined
  now: number
  onStart: () => void
  onRemove: () => void
}) {
  if (endsAt === undefined) {
    return (
      <Button variant="outline" className="min-h-14 justify-self-start text-lg" onClick={onStart}>
        Temporizador de {minutes} min
      </Button>
    )
  }
  const left = secondsLeft(endsAt, now)
  return (
    <Panel className="flex items-center justify-between gap-3 px-4 py-3">
      {left === 0 ? (
        <p role="alert" className="text-2xl font-semibold text-accent">
          Tiempo cumplido
        </p>
      ) : (
        <p
          role="timer"
          aria-label={`Quedan ${formatCountdown(left)}`}
          className="text-3xl tabular-nums"
        >
          {formatCountdown(left)}
        </p>
      )}
      <Button variant="outline" className="min-h-12" onClick={onRemove}>
        {left === 0 ? 'Quitar' : 'Parar'}
      </Button>
    </Panel>
  )
}

/** The timers still running, shown on the pages without a step of their own. */
function RunningTimers({ timers, now }: { timers: Record<string, number>; now: number }) {
  const lefts = Object.values(timers).map((endsAt) => secondsLeft(endsAt, now))
  return (
    <p className="text-center text-ink-soft">
      {lefts.length === 1
        ? 'Un temporizador en marcha'
        : `${lefts.length} temporizadores en marcha`}
    </p>
  )
}

function Finish({
  meal,
  following,
  onPrepared,
  onDone,
  onBack,
}: {
  meal: Meal
  following: Meal[]
  onPrepared: (meals: Meal[]) => void
  onDone: () => void
  onBack: () => void
}) {
  const save = $api.useMutation('put', '/api/meals/{day}/{slot}')
  const offered = meal.prepared ? following : [meal, ...following]
  // The meal just cooked starts ticked; the later ones are the person's call.
  const [chosen, setChosen] = useState<Set<number>>(() => new Set(meal.prepared ? [] : [meal.id]))

  function toggle(id: number) {
    setChosen((current) => {
      const next = new Set(current)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  async function mark() {
    const marked = offered.filter((candidate) => chosen.has(candidate.id))
    try {
      await Promise.all(
        marked.map((candidate) =>
          save.mutateAsync({
            params: { path: { day: candidate.day, slot: candidate.slot } },
            body: {
              recipe_id: candidate.recipe_id,
              title: candidate.title,
              servings: candidate.servings,
              note: candidate.note,
              prepared: true,
            },
          }),
        ),
      )
      onPrepared(marked)
    } catch {
      // client.ts already shows the failure; the view stays open to try again.
    }
  }

  return (
    <section className="grid gap-4">
      <h3 className="text-2xl font-semibold">Ya está</h3>
      {offered.length === 0 ? (
        <>
          <p className="text-ink-soft">Esta comida ya estaba marcada como preparada.</p>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" className="min-h-14 text-lg" onClick={onBack}>
              Anterior
            </Button>
            <Button className="min-h-14 text-lg" onClick={onDone}>
              Cerrar
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-ink-soft">¿Marcar como preparada?</p>
          <Panel className="px-4 py-2">
            {offered.map((candidate) => (
              <CheckField
                key={candidate.id}
                label={
                  candidate.id === meal.id
                    ? 'Esta comida'
                    : `${SLOT_LABELS[candidate.slot]} del ${formatWeekday(candidate.day).toLowerCase()}`
                }
                checked={chosen.has(candidate.id)}
                onChange={() => toggle(candidate.id)}
              />
            ))}
          </Panel>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="outline" className="min-h-14 text-lg" onClick={onDone}>
              Ahora no
            </Button>
            <Button
              className="min-h-14 text-lg"
              disabled={save.isPending || chosen.size === 0}
              onClick={() => void mark()}
            >
              Marcar
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

/** How to stretch the recipe if it falls short, with what the pantry has of each thing. */
function Stretch({ items }: { items: Ingredient[] }) {
  // Only read: stretching never takes from the pantry.
  const pantry = $api.useQuery('get', '/api/pantry')

  return (
    <section aria-labelledby="stretch-title" className="grid gap-3">
      <h3 id="stretch-title" className="text-2xl font-semibold">
        Si se queda corta
      </h3>
      <p className="text-base text-ink-soft">Por cada ración más, añade:</p>
      <Panel>
        <ul className="divide-y divide-line">
          {items.map((item, index) => (
            // oxlint-disable-next-line react/no-array-index-key -- nothing else identifies a line
            <li key={index} className="grid gap-0.5 px-4 py-3">
              <span className="flex justify-between gap-3">
                <span>{item.name}</span>
                <span className="whitespace-nowrap text-ink-soft">{stretchAmount(item)}</span>
              </span>
              {pantry.data && (
                <span className="text-base text-ink-soft">{atHome(item, pantry.data)}</span>
              )}
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  )
}
