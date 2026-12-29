import { describe, it, expect, vi, afterEach } from 'vitest'
import { useImageResizer } from '@/composables/useImageResizer'

class LoadedImage {
  naturalWidth = 2400
  naturalHeight = 1800
  width = 2400
  height = 1800
  onload: (() => void) | null = null
  set src(_: string) { queueMicrotask(() => this.onload?.()) }
}

describe('resizing a picture', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

  it('paints white first, so see-through parts do not turn black in the JPEG', async () => {
    vi.stubGlobal('Image', LoadedImage)
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const drawn: string[] = []
    const ctx = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) { drawn.push(`fill ${this.fillStyle} ${x},${y},${w},${h}`) },
      drawImage() { drawn.push('picture') },
    }
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as any)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob(['x'])))

    await useImageResizer().resizeImage(new File(['png'], 'poster.png', { type: 'image/png' }), 1200, 0.8)

    expect(drawn).toEqual(['fill #fff 0,0,1200,900', 'picture'])
  })
})
