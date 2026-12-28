import { describe, it, expect, vi, beforeEach } from 'vitest'

const { resizeImage } = vi.hoisted(() => ({ resizeImage: vi.fn() }))
vi.mock('@/composables/useImageResizer', () => ({ useImageResizer: () => ({ resizeImage }) }))

import { supabase } from '@/plugins/supabaseClient'
import { uploadStoreImage } from '@/services/MarketplaceService'

const upload = vi.fn()
;(supabase as any).storage = {
  from: () => ({ upload, getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn/${path}` } }) }),
}

const MB = 1024 * 1024
const photo = (bytes: number, name = 'menu.PNG', type = 'image/png') => new File([new Uint8Array(bytes)], name, { type })
const small = new File([new Uint8Array(1000)], 'image.jpg', { type: 'image/jpeg' })

beforeEach(() => {
  resizeImage.mockReset().mockResolvedValue(small)
  upload.mockReset().mockResolvedValue({ error: null })
})

describe('pre-order and post photos', () => {
  it('are resized like product photos before they are uploaded', async () => {
    const original = photo(2 * MB)
    const url = await uploadStoreImage('u1', 'drops', original)
    expect(resizeImage).toHaveBeenCalledWith(original, 1200, 0.8)
    expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^u1\/drops\/.+\.jpg$/), small, { contentType: 'image/jpeg' })
    expect(url).toMatch(/^https:\/\/cdn\/u1\/drops\/.+\.jpg$/)
  })

  it('accept a large camera photo that resizing brings under 5 MB', async () => {
    await uploadStoreImage('u1', 'posts', photo(8 * MB))
    expect(upload).toHaveBeenCalledWith(expect.any(String), small, { contentType: 'image/jpeg' })
  })

  it('upload the original when the phone cannot resize it', async () => {
    resizeImage.mockRejectedValue(new Error('decode failed'))
    const original = photo(2 * MB, 'menu.heic', 'image/heic')
    await uploadStoreImage('u1', 'posts', original)
    expect(upload).toHaveBeenCalledWith(expect.stringMatching(/\.heic$/), original, { contentType: 'image/heic' })
  })

  it('are still refused when the file to upload is over 5 MB', async () => {
    resizeImage.mockRejectedValue(new Error('decode failed'))
    await expect(uploadStoreImage('u1', 'posts', photo(6 * MB))).rejects.toThrow('image_too_big')
    expect(upload).not.toHaveBeenCalled()
  })
})
