/** The height of a bar: a stub for nothing, and never less than 8 px for something. */
export function barHeight(value: number, max: number): string {
  if (value <= 0) return '3px'
  return `max(8px, calc((100% - 1.5rem) * ${value / Math.max(max, 1)}))`
}
