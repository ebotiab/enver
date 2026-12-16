// How a spending category is drawn: an emoji picked from its name and one of the theme's
// category colours. Nobody is asked to choose either: "Alimentación" just shows a trolley.
import type { CSSProperties } from 'react'

import type { Category } from '../../api/client'
import { plain } from '../meals/recipes'

/**
 * What a word of a category's name is drawn as. A word matches when it starts with one of these
 * (so "suscripcion" also finds "suscripciones"), without accents and in lower case. Only emojis
 * every phone in use draws.
 */
const DRAWINGS: readonly (readonly [emoji: string, ...words: string[]])[] = [
  ['🏠', 'vivienda', 'alquiler', 'hipoteca', 'casa', 'hogar', 'piso'],
  ['🛍️', 'compras', 'ropa', 'calzado'],
  ['🛒', 'alimentacion', 'supermercado', 'mercado', 'comida', 'compra'],
  ['💇', 'cuidado', 'belleza', 'peluquer', 'barber', 'higiene'],
  ['🍽️', 'restaurante', 'bares', 'bar', 'cafeteria'],
  ['⛽', 'gasolina', 'combustible'],
  ['🚗', 'coche', 'moto', 'vehiculo', 'aparcamiento', 'parking'],
  ['🚌', 'transporte', 'movilidad', 'metro', 'tren', 'autobus', 'taxi'],
  ['✈️', 'viaje', 'vacacion', 'escapada'],
  ['🎉', 'ocio', 'fiesta', 'entretenimiento', 'cultura', 'cine'],
  ['💊', 'salud', 'farmacia', 'medic', 'dentista'],
  ['📺', 'suscripcion', 'streaming'],
  ['💡', 'suministro', 'luz', 'electricidad', 'agua', 'factura', 'calefaccion'],
  ['📱', 'telefon', 'movil', 'internet', 'fibra'],
  ['🏋️', 'deporte', 'gimnasio'],
  ['📚', 'educacion', 'formacion', 'libro', 'curso', 'estudio'],
  ['🎁', 'regalo'],
  ['🐾', 'mascota'],
  ['🛡️', 'seguro'],
  ['🧾', 'impuesto', 'tasa', 'hacienda'],
  ['👶', 'hijo', 'nino', 'guarderia', 'colegio'],
  ['💻', 'tecnolog', 'electronica', 'informatica'],
  ['🏦', 'banco', 'comision'],
  ['💝', 'donacion', 'donativo'],
  ['📦', 'otro', 'vario'],
]

/** The income categories of a list: where the money comes from, never a line of spending. */
export function incomeSources(categories: readonly Category[] | undefined): Category[] {
  return (categories ?? []).filter((category) => category.kind === 'income')
}

/** The emoji a category's name suggests, or '' when it suggests none. The first word drawn decides. */
export function categoryEmoji(name: string): string {
  for (const word of plain(name).split(/[^\p{L}]+/u)) {
    if (word === '') continue
    const drawn = DRAWINGS.find(([, ...words]) => words.some((start) => word.startsWith(start)))
    if (drawn) return drawn[0]
  }
  return ''
}

/** How many category colours the theme has (`--cat-1` to `--cat-8` in index.css). */
export const CATEGORY_COLOURS = 8

/**
 * The colour of a category: `var(--cat-N)`, or the faint ink for spending without a category.
 * It goes by the order in which the categories were created, so a category keeps its colour when
 * another is added, renamed or moved. With more categories than colours they repeat: the name
 * beside it is what tells a category, never the colour alone.
 */
export function categoryColour(
  categoryId: number | null | undefined,
  categories: readonly Pick<Category, 'id'>[],
): string {
  if (categoryId == null) return 'var(--ink-faint)'
  const older = categories.filter((category) => category.id < categoryId).length
  return `var(--cat-${(older % CATEGORY_COLOURS) + 1})`
}

/** `style` that gives an element a category's colour as its accent. */
export function categoryAccent(
  categoryId: number | null | undefined,
  categories: readonly Pick<Category, 'id'>[],
): CSSProperties {
  return { '--accent': categoryColour(categoryId, categories) } as CSSProperties
}
