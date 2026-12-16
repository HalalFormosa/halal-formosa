import { describe, expect, it } from 'vitest'
import { shapeBackPhotoHighlights } from '@/utils/backPhotoHighlights'
import type { IngredientHighlight } from '@/types/Ingredient'

const box = [{ x: 1, y: 2, width: 3, height: 4 }]
const hit = (keyword: string, color: string, boxes = box): IngredientHighlight => ({ keyword, keyword_zh: '', color, boxes })
const hits = [hit('gelatin', '--ion-color-warning'), hit('pork', '--ion-color-danger'), hit('sugar', '--ion-color-primary'), hit('lost', '--ion-color-warning', [])]

describe('shapeBackPhotoHighlights', () => {
  it('marks nothing on a Halal product', () => {
    expect(shapeBackPhotoHighlights(hits, 'Halal')).toEqual([])
  })

  it('marks the Syubhah and Haram words on a Syubhah or Haram product, and skips ones with no position', () => {
    for (const status of ['Syubhah', 'Haram']) {
      expect(shapeBackPhotoHighlights(hits, status).map((h) => h.keyword)).toEqual(['gelatin', 'pork'])
    }
  })

  it('shows every flagged word as Muslim-friendly on a Muslim-friendly product', () => {
    const out = shapeBackPhotoHighlights(hits, 'Muslim-friendly')
    expect(out.map((h) => h.keyword)).toEqual(['gelatin', 'pork', 'sugar'])
    expect(out.every((h) => h.color === '--ion-color-primary')).toBe(true)
  })
})
