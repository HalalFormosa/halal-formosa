import { describe, it, expect } from 'vitest'
import { planDigest, type ProductRow, type QueueRow } from '../../../supabase/functions/send-product-digest/digest'

const live = (barcode: string, name: string, photo: string | null = null): ProductRow => ({
  barcode, name, photo_front_url: photo, approved: true, is_archived: false, is_rejected: false,
})
let nextId = 1
const q = (type: string, barcode: string, minute: number): QueueRow => ({
  id: nextId++, type, barcode, created_at: `2026-12-05T0${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}:00Z`,
})

describe('planDigest', () => {
  it('sends nothing for an empty queue', () => {
    expect(planDigest([], [])).toEqual({ push: null, newCount: 0, updatedCount: 0, handledIds: [] })
  })

  it('one new product links to the product and shows its photo', () => {
    const row = q('new_product', '4710001', 1)
    const plan = planDigest([row], [live('4710001', 'Mie Sedaap', 'https://x.test/a.jpg')])
    expect(plan.push).toEqual({
      heading: '🆕 New product today',
      content: 'Mie Sedaap is now in Halal Formosa',
      url: 'myapp://item/4710001',
      bigPicture: 'https://x.test/a.jpg',
    })
    expect(plan.handledIds).toEqual([row.id])
  })

  it('ignores a non-https photo', () => {
    const plan = planDigest([q('new_product', 'A1', 1)], [live('A1', 'X', 'http://x.test/a.jpg')])
    expect(plan.push?.bigPicture).toBeUndefined()
  })

  it('many new products list the first three in publish order and link to the feed', () => {
    const queue = [q('new_product', 'D', 4), q('new_product', 'A', 1), q('new_product', 'C', 3), q('new_product', 'B', 2)]
    const plan = planDigest(queue, ['A', 'B', 'C', 'D'].map((b) => live(b, `Name ${b}`)))
    expect(plan.push?.heading).toBe('🆕 4 new products today')
    expect(plan.push?.content).toBe('Name A, Name B, Name C and 1 more')
    expect(plan.push?.url).toBe('myapp://notifications')
    expect(plan.newCount).toBe(4)
  })

  it('counts a product added and updated once, as new, and notes other updates', () => {
    const queue = [q('new_product', 'A', 1), q('update_product', 'A', 2), q('update_product', 'B', 3), q('update_product', 'B', 4)]
    const plan = planDigest(queue, [live('A', 'Alpha'), live('B', 'Beta')])
    expect(plan.newCount).toBe(1)
    expect(plan.updatedCount).toBe(1)
    expect(plan.push?.content).toBe('Alpha is now in Halal Formosa · 1 updated')
    expect(plan.handledIds).toHaveLength(4)
  })

  it('sends nothing on an updates-only day but still clears the queue', () => {
    const queue = [q('update_product', 'A', 1), q('update_product', 'B', 2)]
    const plan = planDigest(queue, [live('A', 'Alpha'), live('B', 'Beta')])
    expect(plan.push).toBeNull()
    expect(plan.updatedCount).toBe(2)
    expect(plan.handledIds).toEqual(queue.map((r) => r.id))
  })

  it('drops products that are no longer live or no longer exist', () => {
    const queue = [q('new_product', 'GONE', 1), q('new_product', 'ARCH', 2), q('new_product', 'UNAP', 3), q('new_product', 'OK', 4)]
    const products: ProductRow[] = [
      { ...live('ARCH', 'Archived'), is_archived: true },
      { ...live('UNAP', 'Unapproved'), approved: false },
      live('OK', 'Fine'),
    ]
    const plan = planDigest(queue, products)
    expect(plan.newCount).toBe(1)
    expect(plan.push?.url).toBe('myapp://item/OK')
    expect(plan.handledIds).toHaveLength(4)
  })

  it('caps long names and the whole message', () => {
    const long = 'Very long product name '.repeat(10)
    const plan = planDigest([q('new_product', 'A', 1)], [live('A', long)])
    expect(plan.push!.content.length).toBeLessThanOrEqual(300)
    expect(plan.push!.content.startsWith('Very long product name Very long produc…')).toBe(true)
  })

  it('falls back when a product has no name', () => {
    const plan = planDigest([q('new_product', 'A', 1)], [live('A', '  ')])
    expect(plan.push?.content).toBe('A new product is now in Halal Formosa')
  })
})
