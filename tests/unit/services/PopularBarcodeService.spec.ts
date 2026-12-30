import { describe, it, expect, vi, beforeEach } from 'vitest'
import { supabase } from '@/plugins/supabaseClient'
import { checkPopularBarcode } from '@/services/PopularBarcodeService'

const rpc = vi.fn()

describe('checkPopularBarcode', () => {
  beforeEach(() => {
    rpc.mockReset()
    ;(supabase as any).rpc = rpc
  })

  it('passes on the database answer', async () => {
    rpc.mockResolvedValue({ data: { popular: true, bonus: 30 }, error: null })
    expect(await checkPopularBarcode('4710088434548')).toEqual({ popular: true, bonus: 30 })
    expect(rpc).toHaveBeenCalledWith('popular_missing_barcode', { p_barcode: '4710088434548' })
  })

  it('keeps the normal screen when the database cannot answer', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'function does not exist' } })
    expect((await checkPopularBarcode('4710088434548')).popular).toBe(false)
    rpc.mockRejectedValue(new Error('offline'))
    expect((await checkPopularBarcode('4710088434548')).popular).toBe(false)
  })

  it('does not ask about text that is not a barcode', async () => {
    expect((await checkPopularBarcode('https://example.com')).popular).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })
})
