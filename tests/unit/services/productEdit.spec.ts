import { beforeEach, describe, expect, it, vi } from 'vitest'

const result = vi.hoisted(() => ({ value: { data: null as unknown, error: null as unknown } }))
const calls = vi.hoisted(() => ({ update: vi.fn(), eq: vi.fn() }))
vi.mock('@/plugins/supabaseClient', () => ({
  supabase: {
    from: () => ({
      update: (values: unknown) => {
        calls.update(values)
        return { eq: (...args: unknown[]) => { calls.eq(...args); return { select: async () => result.value } } }
      },
    }),
  },
}))

import { saveProductEdit } from '@/services/productEdit'

describe('saveProductEdit', () => {
  beforeEach(() => vi.clearAllMocks())

  it('saves the values on that product', async () => {
    result.value = { data: [{ id: 'p1' }], error: null }
    await expect(saveProductEdit('p1', { name: 'Tea' })).resolves.toBeUndefined()
    expect(calls.update).toHaveBeenCalledWith({ name: 'Tea' })
    expect(calls.eq).toHaveBeenCalledWith('id', 'p1')
  })

  it('fails when the database reports an error', async () => {
    result.value = { data: null, error: new Error('network down') }
    await expect(saveProductEdit('p1', {})).rejects.toThrow('network down')
  })

  it('fails when nothing was saved, for example because the product was deleted', async () => {
    result.value = { data: [], error: null }
    await expect(saveProductEdit('p1', {})).rejects.toThrow()
  })
})
