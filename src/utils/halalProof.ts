/**
 * Halal proof on store products.
 *
 * Sellers of food upload proof when they list a product. Nobody at Halal Formosa reviews those
 * uploads, so buyers are only told whether the seller attached something. Never call it verified
 * or certified, and never show or link the files. The files are private: the database gives buyers
 * only has_halal_proof.
 */

/** Food (1, 8), Beverages (2, 9), Snacks (3, 10), Spices & Sauces (4, 11). The second ids are old duplicates. */
const FOOD_CATEGORY_IDS: readonly number[] = [1, 8, 2, 9, 3, 10, 4, 11]

/** Categories where the seller has to attach halal proof. */
export function isFoodCategory(categoryId: number | null | undefined): boolean {
  return categoryId != null && FOOD_CATEGORY_IDS.includes(Number(categoryId))
}

export type HalalProofState = 'submitted' | 'missing'

/** What to tell buyers about a product, or null when the category needs no halal proof or the database gave no yes/no. */
export function halalProofState(product: { category_id?: number | null; has_halal_proof?: boolean | null }): HalalProofState | null {
  if (!isFoodCategory(product.category_id) || product.has_halal_proof == null) return null
  return product.has_halal_proof ? 'submitted' : 'missing'
}
