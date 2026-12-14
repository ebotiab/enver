// The drawing next to a recipe's name: the emoji saved with the recipe or, when it has none, one
// picked from its name. Nobody is asked to choose: a recipe called "Lentejas con verduras" just
// shows a stew.
import type { Recipe } from '../../api/client'

/**
 * What a word of a recipe's name is drawn as. A word matches when it starts with one of these
 * (so "lenteja" also finds "lentejas"), without accents and in lower case. The dish comes before
 * what it is made of: "tortilla" before "calabacín". Only emojis every phone in use draws.
 */
const DRAWINGS: readonly (readonly [emoji: string, ...words: string[]])[] = [
  // Dishes.
  ['🥗', 'ensalad', 'tabule'],
  ['🍲', 'lentej', 'garbanz', 'alubia', 'judion', 'fabada', 'potaje', 'cocido', 'guiso', 'estofad'],
  ['🥣', 'sopa', 'crema', 'pure', 'caldo', 'gazpacho', 'salmorejo', 'avena', 'porridge', 'gachas'],
  ['🥘', 'paella', 'fideua'],
  ['🍚', 'arroz', 'risotto'],
  ['🍝', 'pasta', 'espagueti', 'macarron', 'tallarin', 'fideo', 'lasana', 'canelon', 'noodle'],
  ['🍕', 'pizza'],
  ['🍔', 'hamburgues'],
  ['🌮', 'taco', 'fajita'],
  ['🌯', 'burrito', 'wrap', 'kebab'],
  ['🥪', 'sandwich', 'bocadillo', 'bocata', 'montadito'],
  ['🍞', 'tostada', 'pan'],
  ['🥞', 'tortita', 'crepe', 'gofre'],
  ['🍳', 'tortilla', 'revuelto', 'huevo'],
  ['🍣', 'sushi', 'poke'],
  ['🥟', 'empanad', 'croqueta', 'gyoza'],
  // Fish and meat.
  [
    '🐟',
    'salmon',
    'merluza',
    'bacalao',
    'atun',
    'pescado',
    'lubina',
    'dorada',
    'sardina',
    'trucha',
  ],
  ['🦐', 'gamba', 'langostino', 'marisco', 'mejillon', 'calamar', 'sepia', 'pulpo'],
  ['🍗', 'pollo', 'pavo'],
  ['🥩', 'ternera', 'cerdo', 'lomo', 'filete', 'chuleta', 'solomillo', 'cordero', 'carne'],
  ['🍖', 'costilla', 'albondiga'],
  // Vegetables.
  ['🥔', 'patata'],
  ['🍆', 'berenjena', 'pisto'],
  ['🥦', 'brocoli', 'verdura', 'coliflor', 'menestra'],
  ['🥬', 'espinaca', 'acelga'],
  ['🍄', 'champinon', 'seta'],
  ['🥕', 'zanahoria'],
  ['🍅', 'tomate'],
  ['🥒', 'calabacin', 'pepino'],
  ['🌽', 'maiz'],
  ['🥑', 'aguacate', 'guacamole'],
  // Breakfasts, snacks and sweets.
  ['🥛', 'yogur', 'leche', 'batido', 'kefir'],
  ['🧀', 'queso'],
  ['🍌', 'platano'],
  ['🍎', 'manzana', 'fruta', 'macedonia'],
  ['🍓', 'fresa'],
  ['🍊', 'naranja', 'mandarina'],
  ['🥜', 'nueces', 'nuez', 'almendra', 'frutos'],
  ['🍰', 'tarta', 'bizcocho', 'pastel'],
  ['🍪', 'galleta'],
  ['☕', 'cafe'],
]

/** Lower case and without accents: "Salmón" is "salmon". */
function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

/**
 * The emoji a name suggests, or '' when it suggests none. The first word that is drawn decides:
 * "Arroz con pollo" is rice. Never a guess beyond the table.
 */
export function emojiForName(name: string): string {
  for (const word of plain(name).split(/[^\p{L}]+/u)) {
    if (word === '') continue
    const drawn = DRAWINGS.find(([, ...words]) => words.some((start) => word.startsWith(start)))
    if (drawn) return drawn[0]
  }
  return ''
}

/** A recipe's emoji: the one saved with it, else the one its name suggests, else ''. */
export function recipeEmoji(recipe: Pick<Recipe, 'name'> & { emoji?: string }): string {
  return recipe.emoji || emojiForName(recipe.name)
}

const GRAPHEMES = new Intl.Segmenter('es', { granularity: 'grapheme' })
const DRAWN = /\p{Extended_Pictographic}/u
const FLAG = /^\p{Regional_Indicator}{2}$/u
const JOINER = '\u200d'

/**
 * Whether a text is exactly one emoji: what the form checks before it sends one, so that the
 * person reads what to fix instead of a refusal of the API (`enver/emoji.py` has its rule).
 */
export function isOneEmoji(text: string): boolean {
  if (FLAG.test(text)) return true
  const parts = [...GRAPHEMES.segment(text)]
  return (
    parts.length === 1 &&
    DRAWN.test(text) &&
    !/[\p{L}\p{N}\s]/u.test(text) &&
    !text.startsWith(JOINER) &&
    !text.endsWith(JOINER)
  )
}
