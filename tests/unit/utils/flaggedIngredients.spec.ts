import { describe, it, expect } from 'vitest'
import { flaggedIngredients } from '@/utils/flaggedIngredients'

const dict = { gelatin: '--ion-color-danger', 'natural flavour': '--ion-color-warning', 'sugar': '--ion-color-success', 'lecithin': '--ion-color-primary' }

describe('flaggedIngredients', () => {
  it('lists flagged ingredients worst first and skips plain and halal-coloured ones', () => {
    const r = flaggedIngredients('Sugar, Lecithin, Natural flavour, Water, Gelatin', 'Syubhah', dict)
    expect(r.map((x) => x.name)).toEqual(['Gelatin', 'Natural flavour', 'Lecithin'])
    expect(r.map((x) => x.level)).toEqual(['haram', 'syubhah', 'muslim-friendly'])
  })
  it('a Halal product has none', () => {
    expect(flaggedIngredients('Gelatin', 'Halal', dict)).toEqual([])
  })
  it('Muslim-friendly products downgrade everything to muslim-friendly', () => {
    expect(flaggedIngredients('Gelatin', 'Muslim-friendly', dict)).toEqual([{ name: 'Gelatin', level: 'muslim-friendly' }])
  })
  it('no ingredients gives nothing', () => {
    expect(flaggedIngredients(null, 'Haram', dict)).toEqual([])
  })
})
