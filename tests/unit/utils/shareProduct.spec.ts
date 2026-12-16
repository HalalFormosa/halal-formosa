import { describe, it, expect, vi, beforeEach } from 'vitest'

const share = vi.fn()
vi.mock('@capacitor/share', () => ({ Share: { share: (...a: unknown[]) => share(...a) } }))
vi.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile: vi.fn(), getUri: vi.fn() }, Directory: { Cache: 'CACHE' } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }))

import { productLink, shareProduct } from '@/utils/shareProduct'

const input = { name: 'Wafer', statusLabel: 'Halal', barcode: '123', photoUrl: null, dialogTitle: 'Share' }
beforeEach(() => { share.mockReset(); share.mockResolvedValue(undefined) })

describe('shareProduct', () => {
  it('builds the app link from the barcode', () => {
    expect(productLink('123')).toBe('https://app.halalformosa.com/item/123')
  })
  it('without a photo it shares the caption and link as text', async () => {
    expect(await shareProduct(input)).toBe(true)
    expect(share.mock.calls[0][0].text).toContain('https://app.halalformosa.com/item/123')
    expect(share.mock.calls[0][0].text).toContain('Wafer (Halal)')
  })
  it('falls back to text when the photo cannot be fetched', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    expect(await shareProduct({ ...input, photoUrl: 'https://x.supabase.co/storage/v1/object/public/product-images/a/front.jpg' })).toBe(true)
    expect(share).toHaveBeenCalledTimes(1)
    vi.unstubAllGlobals()
  })
  it('reports false when the share sheet is not shown', async () => {
    share.mockRejectedValue(new Error('cancelled'))
    expect(await shareProduct(input)).toBe(false)
  })
})
