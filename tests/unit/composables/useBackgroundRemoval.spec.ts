import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

const create = vi.hoisted(() => vi.fn())
vi.mock('onnxruntime-web/wasm', () => ({ env: { wasm: {} }, InferenceSession: { create }, Tensor: class {} }))

import { useBackgroundRemoval } from '@/composables/useBackgroundRemoval'

// The model and its engine take about 17 MB of memory, so they load on the first tap, never when a form opens.
describe('background remover loading', () => {
  it('does not load the model when a page sets it up', async () => {
    const remover = useBackgroundRemoval()
    await new Promise((r) => setTimeout(r, 0))
    expect(create).not.toHaveBeenCalled()
    expect(remover).not.toHaveProperty('preloadAIModel')
  })

  it.each([
    'src/views/add-product/AddProductView.vue',
    'src/views/admin/ReviewProductsView.vue',
    'src/views/store/MerchantAddProductView.vue',
  ])('%s does not preload it', (file) => {
    expect(readFileSync(resolve(process.cwd(), file), 'utf8')).not.toContain('preloadAIModel')
  })
})
