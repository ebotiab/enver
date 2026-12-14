// Modo cocina: a recipe to cook from, with the phone propped up and the hands busy. Big text, one
// step at a time with what it needs, big buttons that stay in their place, the screen kept on, and
// a timer wherever a step says minutes, which is seen and heard from any other step.
import { ChevronDown, Timer, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { $api, type Ingredient, type Meal, type Recipe } from '../../api/client'
import { cx } from '../../lib/cx'
import { formatWeekday } from '../../lib/dates'
import { formatCountdown, secondsLeft } from '../../lib/countdown'
import { Button } from '../../ui/Button'
import { CheckField } from '../../ui/Field'
import { Panel } from '../../ui/Page'
import { useChime } from '../../ui/useChime'
import { useWakeLock } from '../../ui/useWakeLock'
import { runningTimers, stepIngredients, stepMinutes, timerKey, type RunningTimer } from './cooking'
import { recipeEmoji } from './emoji'
import { FoodEmoji } from './FoodEmoji'
import { ingredientAmount, servingsLabel } from './reading'
import { StepText, StretchList } from './RecipeBlocks'
import { stepsOf } from './recipes'
import { SLOT_LABELS } from './slots'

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
  const { prepare, ring } = useChime()
  const steps = stepsOf(recipe.steps)
  const ingredients = recipe.ingredients ?? []
  const last = steps.length + 1
  const [page, setPage] = useState(0)
  // When each running timer ends, by step and position in the step. Real time, not a count of
  // ticks: a phone that slept in the background still shows what is left.
  const [timers, setTimers] = useState<Record<string, number>>({})
  const [now, setNow] = useState(() => Date.now())
  // The timers that already rang: each one calls once, whatever is on screen.
  const rung = useRef(new Set<string>())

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

  useEffect(() => {
    for (const [key, endsAt] of Object.entries(timers)) {
      if (endsAt > now || rung.current.has(key)) continue
      rung.current.add(key)
      ring()
    }
  }, [timers, now, ring])

  function start(key: string, minutes: number) {
    // Inside the tap: the only moment a browser lets a page get its sound ready.
    prepare()
    rung.current.delete(key)
    const started = Date.now()
    setNow(started)
    setTimers((current) => ({ ...current, [key]: started + minutes * 60_000 }))
  }
  function remove(key: string) {
    rung.current.delete(key)
    setTimers(({ [key]: _gone, ...rest }) => rest)
  }

  const forWhom = `Para ${servingsLabel(servings)}`
  const stepIndex = page - 1
  const step = page >= 1 && page <= steps.length ? steps[stepIndex] : undefined
  // The timers of the step on screen are drawn in it; the rest, above every page.
  const elsewhere = runningTimers(timers).filter((timer) => timer.step !== stepIndex)

  return (
    // As tall on every page, so that the buttons do not move under the finger from step to step.
    <div className="flex min-h-[68dvh] flex-col gap-4 text-lg sm:min-h-[30rem]">
      {(steps.length > 0 || elsewhere.length > 0) && (
        <div className="sticky top-0 z-10 -mx-1 grid gap-2 bg-surface px-1 py-2">
          {steps.length > 0 && (
            <Progress
              steps={steps.length}
              done={Math.min(page, steps.length)}
              heading={step !== undefined}
              label={
                page === 0
                  ? 'Antes de empezar'
                  : page === last
                    ? 'Todos los pasos hechos'
                    : `Paso ${page} de ${steps.length}`
              }
            />
          )}
          {elsewhere.length > 0 && (
            <ul aria-label="Temporizadores en marcha" className="flex flex-wrap gap-2">
              {elsewhere.map((timer) => (
                <li key={timer.key}>
                  <TimerChip timer={timer} now={now} onRemove={() => remove(timer.key)} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {page === 0 && (
        <section className="grid content-start gap-3">
          <p className="flex items-center gap-3 text-ink-soft">
            <FoodEmoji
              emoji={recipeEmoji(recipe)}
              className="size-14 rounded-2xl bg-accent-soft text-3xl"
            />
            {recipe.minutes ? `${forWhom}, ${recipe.minutes} min` : forWhom}
          </p>
          <h3 className="text-2xl font-semibold">Ingredientes</h3>
          {ingredients.length === 0 ? (
            <p className="text-ink-soft">Esta receta no tiene ingredientes apuntados.</p>
          ) : (
            <Panel>
              <IngredientList ingredients={ingredients} servings={servings} />
            </Panel>
          )}
          {(recipe.stretch ?? []).length > 0 && (
            <section aria-labelledby="stretch-title" className="grid gap-2">
              <h3 id="stretch-title" className="text-2xl font-semibold">
                Si se queda corta
              </h3>
              <div>
                <StretchList items={recipe.stretch ?? []} />
              </div>
            </section>
          )}
          {steps.length === 0 && (
            <p className="text-ink-soft">Esta receta no tiene pasos apuntados.</p>
          )}
          {recipe.notes && <p className="whitespace-pre-line text-ink-soft">{recipe.notes}</p>}
        </section>
      )}

      {step !== undefined && (
        // Keyed by the step: the whole list, unfolded in one step, starts folded in the next.
        <StepPage
          key={stepIndex}
          step={step}
          ingredients={ingredients}
          servings={servings}
          forWhom={forWhom}
        >
          {stepMinutes(step).map((minutes, position) => {
            const key = timerKey(stepIndex, position)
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
        </StepPage>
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
        <div className="sticky bottom-0 mt-auto grid grid-cols-2 gap-3 bg-surface py-2">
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
    </div>
  )
}

/** Where the recipe is: one piece per step, the ones reached filled in, and the words for it. */
function Progress({
  steps,
  done,
  label,
  heading,
}: {
  steps: number
  done: number
  label: string
  /** In a step the words are its heading; the other pages have one of their own. */
  heading: boolean
}) {
  const Label = heading ? 'h3' : 'p'
  return (
    <div className="grid gap-1.5">
      <Label className="text-sm font-semibold tracking-wide text-accent uppercase">{label}</Label>
      <div
        // One piece per step, which a native <progress> cannot draw; the role says the same.
        // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role
        role="progressbar"
        aria-label="Avance de la receta"
        aria-valuemin={0}
        aria-valuemax={steps}
        aria-valuenow={done}
        aria-valuetext={label}
        className="flex gap-1"
      >
        {Array.from({ length: steps }, (_, index) => (
          <span
            // oxlint-disable-next-line react/no-array-index-key -- the pieces are only their place
            key={index}
            className={cx(
              'h-2 min-w-0 flex-1 rounded-full',
              index < done ? 'bg-accent' : 'bg-line',
            )}
          />
        ))}
      </div>
    </div>
  )
}

/** A timer of another step: what it has left or, once over, that it is, until it is put away. */
function TimerChip({
  timer,
  now,
  onRemove,
}: {
  timer: RunningTimer
  now: number
  onRemove: () => void
}) {
  const left = secondsLeft(timer.endsAt, now)
  const where = `Paso ${timer.step + 1}`
  if (left === 0) {
    return (
      <div className="flex items-center gap-1 rounded-full bg-accent py-1 pr-1 pl-4 text-base font-medium text-on-accent">
        <span role="alert">{where}: tiempo cumplido</span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Quitar el temporizador del paso ${timer.step + 1}`}
          className="flex size-10 items-center justify-center rounded-full hover:bg-surface/20"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
    )
  }
  return (
    <p
      role="timer"
      aria-label={`${where}: quedan ${formatCountdown(left)}`}
      className="flex min-h-10 items-center gap-2 rounded-full bg-accent-soft px-4 text-base font-medium"
    >
      <Timer className="size-4 text-accent" aria-hidden />
      {where}
      <span className="tabular-nums">{formatCountdown(left)}</span>
    </p>
  )
}

/** The ingredients with what each comes to for the servings, some or all of them. */
function IngredientList({
  ingredients,
  servings,
  label,
}: {
  ingredients: readonly Ingredient[]
  servings: number
  label?: string
}) {
  return (
    <ul aria-label={label} className="divide-y divide-line">
      {ingredients.map((ingredient, index) => (
        // Nothing else identifies an ingredient: the same name can appear twice.
        // oxlint-disable-next-line react/no-array-index-key
        <li key={index} className="flex justify-between gap-3 px-4 py-3">
          <span className="min-w-0 [overflow-wrap:anywhere]">{ingredient.name}</span>
          <span className="font-medium whitespace-nowrap text-accent tabular-nums">
            {ingredientAmount(ingredient, servings)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * One step: its text as written, what it needs of the recipe's ingredients, its timers and, folded
 * away, the whole list of ingredients, to look something up without leaving the step.
 */
function StepPage({
  step,
  ingredients,
  servings,
  forWhom,
  children,
}: {
  step: string
  ingredients: readonly Ingredient[]
  servings: number
  forWhom: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  // Only the ingredients the step names, with the recipe's own amounts: none is ever made up.
  const named = stepIngredients(step, ingredients).flatMap((index) => {
    const ingredient = ingredients[index]
    return ingredient ? [ingredient] : []
  })
  return (
    <section className="grid content-start gap-4">
      <p className="text-2xl leading-snug [overflow-wrap:anywhere]">
        <StepText step={step} />
      </p>
      {named.length > 0 && (
        <div className="rounded-2xl bg-accent-soft">
          <IngredientList
            ingredients={named}
            servings={servings}
            label="Ingredientes de este paso"
          />
        </div>
      )}
      {children}
      {ingredients.length > 0 && (
        <div className="rounded-2xl border border-line">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
            className="flex min-h-12 w-full items-center gap-2 px-4 text-left text-base text-ink-soft"
          >
            Todos los ingredientes
            <ChevronDown
              className={cx('ml-auto size-5 transition-transform', open && 'rotate-180')}
              aria-hidden
            />
          </button>
          <div id={id} hidden={!open} className="border-t border-line">
            <p className="px-4 pt-3 text-base text-ink-soft">{forWhom}</p>
            <IngredientList
              ingredients={ingredients}
              servings={servings}
              label="Todos los ingredientes"
            />
          </div>
        </div>
      )}
    </section>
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
    <section className="flex flex-1 flex-col gap-4">
      <h3 className="text-2xl font-semibold">Ya está</h3>
      {offered.length === 0 ? (
        <>
          <p className="text-ink-soft">Esta comida ya estaba marcada como preparada.</p>
          <div className="mt-auto grid grid-cols-2 gap-3 py-2">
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
          <div className="mt-auto grid grid-cols-2 gap-3 py-2">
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
