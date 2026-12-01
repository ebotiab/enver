// Small helpers for lists that a person reorders.

/** The list with the item at `index` moved `by` places; unchanged when it would leave the list. */
export function moved<T>(items: readonly T[], index: number, by: number): T[] {
  const target = index + by
  const copy = [...items]
  if (index < 0 || index >= copy.length || target < 0 || target >= copy.length) return copy
  const [item] = copy.splice(index, 1)
  copy.splice(target, 0, item as T)
  return copy
}
