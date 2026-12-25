import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { halalProofState, isFoodCategory } from '@/utils/halalProof'

describe('halalProofState', () => {
  it('says whether the seller attached proof for food', () => {
    expect(halalProofState({ category_id: 4, halal_proof: ['https://x/y.jpg'] })).toBe('submitted')
    expect(halalProofState({ category_id: 3, halal_proof: [] })).toBe('missing')
    expect(halalProofState({ category_id: 1, halal_proof: null })).toBe('missing')
    expect(halalProofState({ category_id: 1, halal_proof: [''] })).toBe('missing')
  })

  it('says nothing for other categories', () => {
    expect(halalProofState({ category_id: 15, halal_proof: ['https://x/y.jpg'] })).toBeNull()
    expect(halalProofState({ category_id: null, halal_proof: [] })).toBeNull()
    expect(isFoodCategory(undefined)).toBe(false)
  })
})

describe('marketplace texts in every language', () => {
  const dir = 'src/locales'
  const read = (file: string) => JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')).marketplace
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'))
  const groups = ['emptyShop', 'noResults', 'halalProof', 'review'] as const

  it.each(files)('%s has every new text', (file) => {
    const m = read(file)
    const en = read('en.json')
    for (const g of groups) {
      expect(Object.keys(m[g])).toEqual(Object.keys(en[g]))
      for (const text of Object.values(m[g])) expect(String(text).trim()).not.toBe('')
    }
    expect(m.errors.review_needs_received_order).toBeTruthy()
  })

  it('never calls the proof verified or certified', () => {
    // Nobody reviews the uploads.
    for (const f of files) expect(Object.values(read(f).halalProof).join(' ')).not.toMatch(/verified|certif|terverifikasi|disahkan|sertifi|tersertifikasi/i)
  })
})
