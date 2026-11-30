// The flat's list in words: its states, whose each thing is, and the list split by state.
import type { FlatItem } from '../../api/client'

type Status = FlatItem['status']
type Scope = FlatItem['scope']

/** The states, in the order the list shows them. */
export const FLAT_STATUSES: readonly { value: Status; label: string; heading: string }[] = [
  { value: 'todo', label: 'Por hacer', heading: 'Por hacer' },
  { value: 'to_agree', label: 'Por acordar', heading: 'Por acordar' },
  { value: 'done', label: 'Hecha', heading: 'Hechas' },
]

export const FLAT_SCOPES: readonly { value: Scope; label: string }[] = [
  { value: 'common', label: 'Común' },
  { value: 'personal', label: 'Personal' },
]

export function scopeLabel(scope: Scope): string {
  return FLAT_SCOPES.find((option) => option.value === scope)?.label ?? scope
}

export type FlatGroup = { status: Status; heading: string; items: FlatItem[] }

/** The groups that have something, in the order of `FLAT_STATUSES`, each in the order given. */
export function flatGroups(items: readonly FlatItem[]): FlatGroup[] {
  return FLAT_STATUSES.map(({ value, heading }) => ({
    status: value,
    heading,
    items: items.filter((item) => item.status === value),
  })).filter((group) => group.items.length > 0)
}
