import { describe, it, expect, vi, beforeEach } from 'vitest'
import { shallowMount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import ProductList from '@/views/store/MerchantProductListView.vue'
import AddProduct from '@/views/store/MerchantAddProductView.vue'
import Settings from '@/views/store/MerchantStoreSettingsView.vue'

// The signed-in user 'manager' manages a community store that 'owner' registered.
const db = vi.hoisted(() => ({
  filters: [] as Array<[string, string, unknown]>,
  inserts: [] as any[],
  updates: [] as Array<{ table: string; row: any }>,
}))
const ui = vi.hoisted(() => ({
  route: { params: {} as Record<string, string>, query: {} as Record<string, string> },
  stores: [] as any[],
}))

vi.mock('@/plugins/supabaseClient', () => {
  const query = (table: string) => {
    let one: any = null
    const q: any = {
      select: () => q,
      order: () => q,
      eq: (col: string, value: unknown) => {
        db.filters.push([table, col, value])
        if (table === 'merchant_stores' && col === 'id') one = ui.stores.find(s => s.id === value) ?? null
        return q
      },
      insert: (row: any) => { db.inserts.push(row); return q },
      update: (row: any) => { db.updates.push({ table, row }); return q },
      single: async () => ({ data: one, error: null }),
      maybeSingle: async () => ({ data: one, error: null }),
      then: (resolve: any, reject: any) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    }
    return q
  }
  return {
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: { id: 'manager' } } }),
        getSession: async () => ({ data: { session: { user: { id: 'manager' } } } }),
      },
      from: query,
      rpc: async () => ({ data: [], error: null }),
    },
  }
})

vi.mock('/favicon-32x32.png', () => ({ default: '' }))
vi.mock('@/services/MarketplaceService', async (original) => ({
  ...(await original<object>()),
  getManagedStores: async () => ui.stores,
}))
vi.mock('vue-router', async (original) => ({
  ...(await original<object>()),
  useRoute: () => ui.route,
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/composables/useCameraRestore', () => ({
  saveCameraDraft: vi.fn(), clearCameraDraft: vi.fn(), consumeCameraRestore: async () => null,
}))
vi.mock('@/composables/useBackgroundRemoval', () => ({
  useBackgroundRemoval: () => ({ removeAndAddWhiteBg: vi.fn(), preloadAIModel: vi.fn() }),
}))
vi.mock('@ionic/vue', async (original) => ({
  ...(await original<object>()),
  toastController: { create: async () => ({ present: async () => {} }) },
}))

const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
const render = async (view: any) => {
  const wrapper = shallowMount(view, { global: { plugins: [i18n], renderStubDefaultSlot: true } })
  await flushPromises()
  return wrapper
}
const setup = (wrapper: any) => wrapper.vm.$.setupState as any

describe('a community manager who does not own the store', () => {
  beforeEach(() => {
    db.filters = []
    db.inserts = []
    db.updates = []
    ui.route = { params: {}, query: {} }
    ui.stores = [{ id: 'store-1', user_id: 'owner', name: 'Mosque shop', payment_methods: ['cash'] }]
  })

  it('sees the products of the community store', async () => {
    await render(ProductList)
    expect(db.filters).toContainEqual(['store_products', 'store_id', 'store-1'])
  })

  it('sees the products of the store asked for in the address', async () => {
    ui.stores.push({ id: 'store-2', user_id: 'owner', name: 'Second shop' })
    ui.route.query = { store: 'store-2' }
    await render(ProductList)
    expect(db.filters).toContainEqual(['store_products', 'store_id', 'store-2'])
  })

  it('adds a product to the store under the store account', async () => {
    const wrapper = await render(AddProduct)
    Object.assign(setup(wrapper).form, { name: 'Dates', price: 100, images: ['https://img.test/a.jpg'], category_id: 99 })
    await setup(wrapper).saveProduct()
    await flushPromises()
    expect(db.inserts[0]).toMatchObject({ store_id: 'store-1', user_id: 'owner' })
  })

  it('saves store settings without touching the owner sender details', async () => {
    const wrapper = await render(Settings)
    expect(setup(wrapper).store?.id).toBe('store-1')
    await setup(wrapper).saveSettings()
    const saved = db.updates.find(u => u.table === 'merchant_stores')!.row
    expect(saved.name).toBe('Mosque shop')
    expect(Object.keys(saved).filter(k => k.startsWith('sender_'))).toEqual([])
    expect(wrapper.text()).not.toContain(en.store.settings.senderName)
  })
})
