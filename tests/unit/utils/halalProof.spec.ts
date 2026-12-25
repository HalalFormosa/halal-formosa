import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { halalProofState, isFoodCategory } from '@/utils/halalProof'

describe('halalProofState', () => {
  it('says whether the seller attached proof for food', () => {
    expect(halalProofState({ category_id: 4, has_halal_proof: true })).toBe('submitted')
    expect(halalProofState({ category_id: 3, has_halal_proof: false })).toBe('missing')
  })

  it('says nothing when the database does not have the yes/no yet', () => {
    // "No halal proof provided" would be a false statement about the seller.
    expect(halalProofState({ category_id: 1 })).toBeNull()
    expect(halalProofState({ category_id: 1, has_halal_proof: null })).toBeNull()
  })

  it('says nothing for other categories', () => {
    expect(halalProofState({ category_id: 15, has_halal_proof: true })).toBeNull()
    expect(halalProofState({ category_id: null, has_halal_proof: false })).toBeNull()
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

  it.each(files)('%s tells sellers who can open the files', (file) => {
    const text = JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')).merchant.products
    expect(text.halalProofPrivate).toContain('Halal Formosa')
    expect(text.halalProofUploadFailed.trim()).not.toBe('')
  })

  it('never calls the proof verified or certified', () => {
    // Nobody reviews the uploads.
    for (const f of files) expect(Object.values(read(f).halalProof).join(' ')).not.toMatch(/verified|certif|terverifikasi|disahkan|sertifi|tersertifikasi/i)
  })
})
