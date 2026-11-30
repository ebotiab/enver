/** A note's short stable name from its title: `Cómo trabajo` → `como-trabajo`. */
export function slugify(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '')
}

/** What the API accepts: lowercase letters and digits, with single hyphens between them. */
export const SLUG_PATTERN = '[a-z0-9]+(-[a-z0-9]+)*'
