// Sections of the supermarket: moving one along the route. The grouping itself is the API's.

/** The ids with `id` moved one place earlier (-1) or later (+1); unchanged at either end. */
export function moveSection(ids: readonly number[], id: number, step: -1 | 1): number[] {
  const from = ids.indexOf(id)
  const to = from + step
  if (from === -1 || to < 0 || to >= ids.length) return [...ids]
  const moved = [...ids]
  ;[moved[from], moved[to]] = [moved[to]!, moved[from]!]
  return moved
}
