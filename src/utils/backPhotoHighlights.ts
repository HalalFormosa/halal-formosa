import type { IngredientHighlight } from '@/types/Ingredient'

const DANGER = '--ion-color-danger'
const WARNING = '--ion-color-warning'
const PRIMARY = '--ion-color-primary'

/**
 * Which of the words found on a back photo to mark, and in what colour. Same rule as the product page:
 * a Halal product has nothing to mark; on a Muslim-friendly product the Syubhah and Haram words are shown
 * as Muslim-friendly; a Syubhah or Haram product marks its Syubhah and Haram words only.
 */
export function shapeBackPhotoHighlights(hits: IngredientHighlight[], status: string): IngredientHighlight[] {
  if (status === 'Halal') return []
  const out: IngredientHighlight[] = []
  for (const h of hits) {
    if (!h.boxes?.length) continue
    const flagged = h.color === DANGER || h.color === WARNING
    if (status === 'Muslim-friendly') {
      if (flagged || h.color === PRIMARY) out.push({ ...h, color: PRIMARY })
    } else if (flagged) {
      out.push(h)
    }
  }
  return out
}
