import { describe, it, expect, vi, beforeEach } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import MerchantAddProductView from '@/views/store/MerchantAddProductView.vue'

const STORE = '00000000-0000-0000-0000-000000000001'
const db = vi.hoisted(() => ({
  product: null as any,
  updates: [] as any[],
  uploads: [] as { bucket: string; path: string }[],
  removed: [] as { bucket: string; paths: string[] }[],
  uploadError: null as any,
  saveError: null as any,
}))
const toasts = vi.hoisted(() => [] as any[])

vi.mock('@/plugins/supabaseClient', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'seller' } } } }) },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => { db.uploads.push({ bucket, path }); return { error: db.uploadError } },
        remove: async (paths: string[]) => { db.removed.push({ bucket, paths }); return { error: null } },
        createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}`, error: null })), error: null }),
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://public/${path}` } }),
      }),
    },
    from: (table: string) => {
      let result: any = { data: [], error: null }
      if (table === 'store_products') result = { data: db.product, error: null }
      if (table === 'store_product_categories') result = { data: [{ id: 1, name: 'Food' }], error: null }
      if (table === 'store_product_legacy_proofs') result = { data: [{ id: 'old1', url: 'https://public/old.jpg' }], error: null }
      const q: any = {
        select: () => q, eq: () => q, in: () => q, order: () => q, single: () => q,
        update: (row: any) => { db.updates.push(row); result = { data: null, error: db.saveError }; return q },
        then: (a: any, b: any) => Promise.resolve(result).then(a, b),
      }
      return q
    },
  },
}))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<div />' } }))
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'p1' }, query: {}, fullPath: '/x' }), useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }))
vi.mock('@/composables/useSellerStores', async () => {
  const { ref } = await import('vue')
  return { useSellerStores: () => ({ stores: ref([]), storeId: ref(STORE), loadStores: async () => {} }) }
})
vi.mock('@/composables/useBackgroundRemoval', () => ({ useBackgroundRemoval: () => ({ removeAndAddWhiteBg: vi.fn(), preloadAIModel: vi.fn() }) }))
vi.mock('@/composables/useCameraRestore', () => ({ saveCameraDraft: vi.fn(), clearCameraDraft: vi.fn(), consumeCameraRestore: async () => null }))
vi.mock('@ionic/vue', async (original) => ({
  ...(await original<object>()),
  toastController: { create: async (o: any) => { toasts.push(o); return { present: async () => {}, dismiss: async () => {} } } },
}))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
async function open(proof: string[]) {
  db.product = { id: 'p1', name: 'Paste', price: 100, category_id: 1, store_id: STORE, halal_proof: proof, images: [] }
  const w = shallowMount(MerchantAddProductView, { global: { plugins: [i18n], renderStubDefaultSlot: true, stubs: { transition: false, 'ion-button': { template: '<button><slot /></button>' } } } })
  await flushPromises()
  return w
}
const thumbs = (w: any) => w.findAll('[data-testid="proof-thumb"]')
async function pick(w: any, name: string, type: string) {
  const input = w.find('input[accept="image/*,application/pdf"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['x'], name, { type })], configurable: true })
  await input.trigger('change')
  await flushPromises()
}
const save = async (w: any) => { await w.find('.save-btn').trigger('click'); await flushPromises() }

beforeEach(() => {
  Object.assign(db, { updates: [], uploads: [], removed: [], uploadError: null, saveError: null })
  toasts.length = 0
})

describe('halal proof on the product form', () => {
  it('uploads to the private bucket, in the folder of the store', async () => {
    const w = await open([])
    await pick(w, 'cert.PDF', 'application/pdf')
    expect(db.uploads).toHaveLength(1)
    expect(db.uploads[0].bucket).toBe('halal-proofs')
    expect(db.uploads[0].path).toMatch(new RegExp(`^${STORE}/\\d+_[a-z0-9]+\\.pdf$`))
    await save(w)
    expect(db.updates[0].halal_proof).toEqual([db.uploads[0].path])
    expect(JSON.stringify(db.updates[0])).not.toContain('http')
  })

  it('shows private files through signed links, PDFs as a document', async () => {
    const w = await open([`${STORE}/a.jpg`, `${STORE}/b.pdf`, 'legacy:old1'])
    expect(thumbs(w)).toHaveLength(3)
    expect(thumbs(w)[0].find('img').attributes('src')).toBe(`https://signed/${STORE}/a.jpg`)
    expect(thumbs(w)[1].find('img').exists()).toBe(false)
    expect(thumbs(w)[2].find('img').attributes('src')).toBe('https://public/old.jpg')
  })

  it('deletes a removed file only after the product is saved', async () => {
    const w = await open([`${STORE}/a.jpg`, `${STORE}/b.jpg`, 'legacy:old1'])
    await thumbs(w)[2].find('.remove-img').trigger('click')
    await thumbs(w)[0].find('.remove-img').trigger('click')
    expect(db.removed).toEqual([])
    await save(w)
    expect(db.updates[0].halal_proof).toEqual([`${STORE}/b.jpg`])
    expect(db.removed).toEqual([{ bucket: 'halal-proofs', paths: [`${STORE}/a.jpg`] }])
  })

  it('keeps the file when saving fails', async () => {
    const w = await open([`${STORE}/a.jpg`, `${STORE}/b.jpg`])
    db.saveError = { message: 'nope' }
    await thumbs(w)[0].find('.remove-img').trigger('click')
    await save(w)
    expect(db.removed).toEqual([])
  })

  it('says so when an upload fails', async () => {
    const w = await open([])
    db.uploadError = { message: 'too big' }
    await pick(w, 'cert.jpg', 'image/jpeg')
    expect(thumbs(w)).toHaveLength(0)
    expect(toasts.at(-1).message).toBe(i18n.global.t('merchant.products.halalProofUploadFailed'))
  })
})
