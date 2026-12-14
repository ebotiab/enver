// One day of the menu. On a wide screen, its four meals side by side, always. On a phone the day
// is as short as what it holds: a planned meal is a card, the slots still empty share one line
// to add to any of them, and a day already gone folds into a line that says what it had.
import { Check, ChevronDown, Pencil } from 'lucide-react'
import { useId, type Ref } from 'react'

import type { Meal } from '../../api/client'
import { cx } from '../../lib/cx'
import { formatDayMonth, formatLongDay, formatWeekday } from '../../lib/dates'
import { FoodEmoji } from './FoodEmoji'
import { daySummary, mealDetails } from './menu'
import { mealName, SLOT_LABELS, SLOTS, slotAccent, type Slot } from './slots'

type Props = {
  day: string
  /** Today's date. */
  date: string
  /** The meals of this day. */
  meals: readonly Meal[]
  /** The drawing of a planned meal; empty for the neutral mark. */
  emojiOf: (meal: Meal) => string
  /** Whether a meal's recipe can be opened to read: it is planned with one that still exists. */
  hasRecipe: (meal: Meal) => boolean
  /** A day already gone, folded on a phone until asked for. Undefined: this day never folds. */
  folded?: boolean
  onFold?: (folded: boolean) => void
  /** The recipe of a planned meal, to read it. */
  onRead: (meal: Meal) => void
  /** The form of a slot: to plan it, or to change what it has. */
  onEdit: (slot: Slot, meal?: Meal) => void
  ref?: Ref<HTMLElement>
}

export function MenuDay({
  day,
  date,
  meals,
  emojiOf,
  hasRecipe,
  folded,
  onFold,
  onRead,
  onEdit,
  ref,
}: Props) {
  const isToday = day === date
  const listId = useId()
  const name = isToday ? 'Hoy' : formatWeekday(day)
  return (
    <section
      ref={ref}
      aria-label={formatLongDay(day)}
      className="grid scroll-mt-4 scroll-mb-28 gap-x-3 gap-y-2 px-3 py-3 sm:grid-cols-[6rem_minmax(0,1fr)] sm:gap-y-1.5 sm:px-4"
    >
      {folded !== undefined && (
        // Only a phone folds: a wide screen always has the whole week.
        <button
          type="button"
          aria-expanded={!folded}
          aria-controls={listId}
          onClick={() => onFold?.(!folded)}
          className="-my-1.5 flex min-h-10 items-center gap-2 text-left text-ink-faint sm:hidden"
        >
          <span className="font-display font-semibold">{name}</span>
          <span className="text-sm">{formatDayMonth(day)}</span>
          <span className="ml-auto flex min-w-0 items-center gap-1.5 text-sm">
            {folded &&
              (meals.length === 0 ? (
                daySummary(0)
              ) : (
                <>
                  <span aria-hidden className="flex gap-0.5">
                    {meals.map((meal) => (
                      <FoodEmoji
                        key={meal.slot}
                        emoji={emojiOf(meal)}
                        className="size-5 text-base"
                      />
                    ))}
                  </span>
                  <span className="sr-only">{daySummary(meals.length)}</span>
                </>
              ))}
            <ChevronDown
              className={cx('size-5 shrink-0 transition-transform', !folded && 'rotate-180')}
              aria-hidden
            />
          </span>
        </button>
      )}
      <p
        className={cx(
          'items-baseline gap-2 sm:block sm:pt-2',
          folded === undefined ? 'flex' : 'hidden',
          day < date && 'text-ink-faint',
        )}
      >
        <span
          className={cx(
            'font-display font-semibold sm:block',
            // Today stands out on a phone, where the week is a long column: a filled label.
            isToday &&
              'text-accent max-sm:rounded-full max-sm:bg-accent max-sm:px-3 max-sm:py-0.5 max-sm:text-on-accent',
          )}
        >
          {name}
        </span>
        <span className={cx('text-sm text-ink-soft sm:block', isToday && 'max-sm:font-medium')}>
          {formatDayMonth(day)}
        </span>
      </p>
      {/*
        On a phone the planned meals come first, each on its line, and the empty slots after
        them, in one line; with room, the four slots side by side in the order of the day.
      */}
      <ul
        id={listId}
        className={cx(
          'flex-wrap gap-1 sm:grid sm:grid-cols-2 sm:gap-1.5 xl:grid-cols-4',
          folded ? 'hidden' : 'flex',
        )}
      >
        {SLOTS.map((slot) => {
          const meal = meals.find((candidate) => candidate.slot === slot)
          return (
            <li
              key={slot}
              style={slotAccent(slot)}
              className={cx('min-w-0', meal ? 'basis-full' : 'order-last flex-auto sm:order-none')}
            >
              {meal ? (
                <MealCard
                  slot={slot}
                  meal={meal}
                  emoji={emojiOf(meal)}
                  onOpen={hasRecipe(meal) ? () => onRead(meal) : () => onEdit(slot, meal)}
                  onEdit={hasRecipe(meal) ? () => onEdit(slot, meal) : undefined}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => onEdit(slot)}
                  className="flex min-h-10 w-full items-center justify-center rounded-lg border border-dashed border-accent/50 px-1 text-center transition-colors hover:bg-accent-soft sm:block sm:min-h-11 sm:rounded-lg sm:border-0 sm:border-l-[3px] sm:border-solid sm:border-transparent sm:px-3 sm:py-2 sm:text-left"
                >
                  <span className="text-[0.8125rem] font-medium whitespace-nowrap text-accent sm:block sm:text-sm">
                    <span aria-hidden className="sm:hidden">
                      +{' '}
                    </span>
                    {SLOT_LABELS[slot]}
                  </span>
                  <span className="text-ink-faint max-sm:sr-only sm:block">Añadir</span>
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function MealCard({
  slot,
  meal,
  emoji,
  onOpen,
  onEdit,
}: {
  slot: Slot
  meal: Meal
  emoji: string
  /** What a tap on the meal does: its recipe to read, or its form when it has none. */
  onOpen: () => void
  /** The meal's form, apart, when the tap opens the recipe. */
  onEdit?: () => void
}) {
  const details = mealDetails(meal)
  return (
    // Each meal of the day in its own colour: the edge, the wash and the slot's name.
    <div className="relative flex h-full rounded-lg border-l-[3px] border-accent bg-accent-soft">
      <button
        type="button"
        onClick={onOpen}
        data-prepared={meal.prepared || undefined}
        className="grid min-h-11 min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] content-start items-start gap-x-2.5 rounded-lg px-3 py-2 text-left sm:gap-x-2"
      >
        <span className="col-start-2 text-sm font-medium text-accent sm:col-span-2 sm:col-start-1">
          {SLOT_LABELS[slot]}
        </span>
        <span className="relative col-start-1 row-span-2 row-start-1 self-center sm:row-span-1 sm:row-start-2 sm:self-start">
          <FoodEmoji emoji={emoji} className="size-10 text-3xl sm:size-6 sm:text-xl" />
          {meal.prepared && (
            // Seen at a glance; "ya preparado", below, says it in words.
            <span
              aria-hidden
              data-mark="prepared"
              className="absolute -right-1 -bottom-1 inline-flex size-4 items-center justify-center rounded-full bg-accent text-on-accent ring-2 ring-surface"
            >
              <Check className="size-3" strokeWidth={3} />
            </span>
          )}
        </span>
        <span className="col-start-2 block min-w-0">
          <span className="block font-medium">{mealName(meal)}</span>
          {details && <span className="block text-sm text-ink-soft">{details}</span>}
          {meal.note && <span className="block text-sm text-ink-soft">{meal.note}</span>}
        </span>
      </button>
      {onEdit && (
        <button
          type="button"
          aria-label={`Cambiar ${SLOT_LABELS[slot].toLowerCase()}`}
          title="Cambiar esta comida"
          onClick={onEdit}
          // Beside the meal on a phone; in its corner where the cards are narrow, out of the name's way.
          className="inline-flex w-10 shrink-0 items-center justify-center rounded-lg text-accent opacity-70 transition-opacity hover:opacity-100 sm:absolute sm:top-0 sm:right-0 sm:size-10"
        >
          <Pencil className="size-4" aria-hidden />
        </button>
      )}
    </div>
  )
}
