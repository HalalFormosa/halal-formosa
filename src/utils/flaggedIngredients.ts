import { highlightIngredients } from '@/utils/useIngredientHighlighter'

export type FlagLevel = 'haram' | 'syubhah' | 'muslim-friendly'
export interface FlaggedIngredient { name: string; level: FlagLevel }

const LEVEL_BY_COLOR: Record<string, FlagLevel> = {
  '--ion-color-danger': 'haram',
  '--ion-color-warning': 'syubhah',
  '--ion-color-primary': 'muslim-friendly',
}
const ORDER: Record<FlagLevel, number> = { haram: 0, syubhah: 1, 'muslim-friendly': 2 }

/**
 * The ingredients the product page would highlight, worst first. Same matcher and the same
 * Muslim-friendly downgrade as the details page; a Halal product has none.
 */
export function flaggedIngredients(
  ingredients: string | null | undefined,
  status: string,
  dictionary: Record<string, string>,
): FlaggedIngredient[] {
  if (!ingredients || status === 'Halal') return []
  const out: FlaggedIngredient[] = []
  for (const part of highlightIngredients(ingredients, dictionary, status)) {
    if (!part.highlighted) continue
    const color = part.html.match(/var\((--ion-color-[^)]+)\)/)?.[1] ?? ''
    const level = LEVEL_BY_COLOR[color]
    if (!level) continue
    // The name is the text inside the highlight span, taken as is rather than by stripping tags.
    const name = part.html.match(/^<span[^>]*>([\s\S]*)<\/span>$/)?.[1] ?? part.html
    out.push({ name: name.trim(), level })
  }
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level])
}
