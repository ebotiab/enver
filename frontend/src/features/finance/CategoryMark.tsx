// The drawing in front of a category or a movement: the category's emoji on a soft disc of its
// colour, or an icon that says what kind of movement it is. Decoration: the words beside it
// already say everything, so it is never read out.
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Tag,
  TrendingUp,
  Undo2,
  type LucideIcon,
} from 'lucide-react'

import type { Category, Transaction } from '../../api/client'
import { categoryAccent, categoryEmoji } from './categories'

const DISC = 'inline-flex size-9 shrink-0 items-center justify-center rounded-full leading-none'

/** A category's emoji, or a neutral tag when its name suggests none. Takes the accent around it. */
export function CategoryMark({ name }: { name: string }) {
  const emoji = categoryEmoji(name)
  return (
    <span aria-hidden data-emoji={emoji} className={`${DISC} bg-accent-soft text-lg`}>
      {emoji || <Tag className="size-4 text-accent" />}
    </span>
  )
}

const KIND_ICONS: Record<Exclude<Transaction['kind'], 'expense'>, LucideIcon> = {
  income: ArrowDownLeft,
  refund: Undo2,
  investment: TrendingUp,
  withdrawal: ArrowUpRight,
  transfer: ArrowLeftRight,
}

/** An expense shows its category; anything else, what kind of movement it is. */
export function MovementMark({
  transaction,
  categories,
}: {
  transaction: Pick<Transaction, 'kind' | 'category_id'>
  categories: readonly Category[]
}) {
  if (transaction.kind === 'expense') {
    const category = categories.find((candidate) => candidate.id === transaction.category_id)
    return (
      <span className="inline-flex" style={categoryAccent(category?.id, categories)}>
        <CategoryMark name={category?.name ?? ''} />
      </span>
    )
  }
  const Icon = KIND_ICONS[transaction.kind]
  return (
    <span aria-hidden data-kind={transaction.kind} className={`${DISC} bg-paper text-ink-soft`}>
      <Icon className="size-4" />
    </span>
  )
}
