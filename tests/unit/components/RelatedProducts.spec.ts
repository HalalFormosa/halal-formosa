import { describe, it, expect, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import RelatedProducts from '@/components/store/RelatedProducts.vue'

// A database without has_halal_proof: naming the column fails the whole query, like PostgREST does.
vi.mock('@/plugins/supabaseClient', () => ({
  supabase: {
    from: () => {
      let result: any
      const q: any = new Proxy({}, {
        get: (_, k) => k === 'then'
          ? (a: any, b: any) => Promise.resolve(result).then(a, b)
          : (arg: any) => {
              if (k === 'select') result = String(arg).includes('has_halal_proof')
                ? { data: null, error: { code: '42703' } }
                : { data: [{ id: 'p2', name: 'Mochi', price: 50, images: [], category_id: 1 }], error: null }
              return q
            },
      })
      return q
    },
  },
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

describe('related products', () => {
  it('still load when the database has no halal proof flag yet, without a claim about proof', async () => {
    const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
    const w = shallowMount(RelatedProducts, {
      props: { productId: 'p1', storeId: 's1', categoryId: 1 } as any,
      global: { plugins: [i18n], renderStubDefaultSlot: true, stubs: { HalalProofLabel: false } },
    })
    await flushPromises()
    expect(w.text()).toContain('Mochi')
    expect(w.find('[data-testid="halal-proof-label"]').exists()).toBe(false)
  })
})
