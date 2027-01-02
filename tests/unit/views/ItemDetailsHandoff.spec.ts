import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import { handOffProduct, clearHandoffs } from '@/services/detailHandoff'

// Ionic components become plain elements; the page lifecycle hook runs on mount.
const ion = vi.hoisted(() => [
  'IonPage', 'IonContent', 'IonSkeletonText', 'IonChip', 'IonButton', 'IonHeader', 'IonModal', 'IonIcon', 'IonItem',
  'IonLabel', 'IonCard', 'IonInput', 'IonList', 'IonListHeader', 'IonToast',
])
vi.mock('@ionic/vue', async () => {
  const { defineComponent, h, onMounted } = await import('vue')
  const mod: Record<string, any> = {}
  ion.forEach(t => {
    mod[t] = defineComponent({ name: t, inheritAttrs: true, setup: (_p, { slots }) => () => h('div', { 'data-ion': t }, slots.default?.()) })
  })
  mod.onIonViewWillEnter = (fn: () => void) => onMounted(fn)
  mod.onIonViewDidEnter = () => {}
  mod.onIonViewWillLeave = () => {}
  mod.popoverController = { dismiss: vi.fn() }
  mod.useIonRouter = () => ({ navigate: vi.fn() })
  return mod
})
vi.mock('swiper/vue', async () => {
  const { defineComponent, h } = await import('vue')
  const box = (name: string) => defineComponent({ name, setup: (_p, { slots }) => () => h('div', { class: name }, slots.default?.()) })
  return { Swiper: box('swiper'), SwiperSlide: box('swiper-slide') }
})
vi.mock('swiper/modules', () => ({ Pagination: {}, Zoom: {} }))
const query = vi.hoisted(() => ({ value: {} as Record<string, string> }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { barcode: '4710' }, query: query.value, path: '/item/4710', fullPath: '/item/4710' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/AuditHistoryLog.vue', () => ({ default: { template: '<div class="audit" />' } }))
vi.mock('@/components/StoreLogoBar.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/SaveLimitSheet.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/SaveProductSheet.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/discover/LoveButton.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/composables/useLoves', () => ({ useLoves: () => ({ seed: vi.fn(), stateOf: () => ({ loved: false, count: 0 }), toggle: vi.fn() }) }))
vi.mock('@/composables/useDiscoveryQuest', () => ({ useDiscoveryQuest: () => ({ startDwell: vi.fn(), cancelDwell: vi.fn() }) }))
vi.mock('@/components/ads/HouseAdNativeCard.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/views/add-product/AddProductView.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/composables/userProfile', () => ({ userRole: ref('') }))
vi.mock('@/composables/useSubscriptionStatus', () => ({ isDonor: ref(true), isAdFree: ref(true) }))
vi.mock('@/composables/useAdFallback', () => ({ useAdSlotCollapsed: () => ref(false), adSpaceStyle: () => ({}) }))
vi.mock('@/plugins/admob', () => ({ scheduleBannerUpdate: vi.fn() }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn().mockResolvedValue(undefined) } }))

import ItemDetailsView from '@/views/search/ItemDetailsView.vue'

/** A PostgREST-like builder: every filter returns itself, awaiting it gives `result`. */
function builder(result: Promise<any>) {
  const b: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (res: any, rej: any) => result.then(res, rej)
      return () => b
    },
  })
  return b
}

const fullRow = {
  id: 'p1', barcode: '4710', name: 'Instant Noodles', status: 'Halal', ingredients: 'flour, salt', description: 'Tasty',
  photo_front_url: 'https://x/storage/v1/object/public/product-images/4710/front.jpg', photo_back_url: null,
  product_category_id: 3, product_categories: { id: 3, name: 'Noodles' }, product_stores: [], partner: null,
  created_at: '2026-01-01T00:00:00Z', added_by: null,
}

let resolveProduct: (v: any) => void
let tables: string[]

function mountPage() {
  return mount(ItemDetailsView, {
    global: { mocks: { $t: (k: string) => k, $te: () => false } },
  })
}

describe('ItemDetailsView card hand-off', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearHandoffs()
    query.value = {}
    ;(globalThis as any).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
    tables = []
    const productResult = new Promise(r => { resolveProduct = r })
    vi.mocked(supabase.from).mockImplementation(((name: string) => {
      tables.push(name)
      if (name === 'products') return builder(productResult)
      return builder(Promise.resolve({ data: [], error: null, count: 0 }))
    }) as any)
    ;(supabase as any).rpc = vi.fn(() => builder(Promise.resolve({ data: null, error: null })))
  })

  it('paints the card data at once, then the full page when the product row arrives', async () => {
    handOffProduct({
      barcode: '4710', name: 'Noodles (card)', status: 'Halal', photo_front_url: fullRow.photo_front_url,
      product_categories: { name: 'Noodles' },
    }, 'https://x/storage/v1/object/public/product-images/4710/front_thumb.jpg')

    const w = mountPage()
    await flushPromises()

    // Product query still pending: header from the card, placeholders below, no skeleton page.
    expect(w.find('.skeleton-container').exists()).toBe(false)
    expect(w.find('h2.product-title').text()).toBe('Noodles (card)')
    expect(w.text()).toContain('search.status.Halal')
    expect(w.find('.hero-thumb').attributes('src')).toContain('front_thumb.jpg')
    expect(w.find('.swiper-slide img').attributes('src')).toBe(fullRow.photo_front_url)
    expect(w.find('.preview-rest').exists()).toBe(true)
    expect(w.find('.ingredients-card').exists()).toBe(false)

    resolveProduct({ data: fullRow, error: null })
    await flushPromises()

    expect(w.find('h2.product-title').text()).toBe('Instant Noodles')
    expect(w.find('.ingredients-card').exists()).toBe(true)
    expect(w.find('.preview-rest').exists()).toBe(false)
    expect(tables.filter(t => t === 'products')).toHaveLength(1) // related products wait for their section
  })

  it('a cold open (no hand-off) shows the skeleton until the row arrives', async () => {
    const w = mountPage()
    await flushPromises()
    expect(w.find('.skeleton-container').exists()).toBe(true)
    expect(w.find('h2.product-title').exists()).toBe(false)

    resolveProduct({ data: fullRow, error: null })
    await flushPromises()
    expect(w.find('.skeleton-container').exists()).toBe(false)
    expect(w.find('h2.product-title').text()).toBe('Instant Noodles')
  })

  it('opens the edit form from a rejection notice even when the account loads after the product', async () => {
    query.value = { edit: 'true' }
    let resolveUser!: (v: any) => void
    vi.mocked(supabase.auth.getUser).mockReturnValue(new Promise(r => { resolveUser = r }) as any)
    const w = mountPage()
    resolveProduct({ data: { ...fullRow, added_by: 'u1' }, error: null })
    await flushPromises()
    expect(w.findAll('[data-ion="IonModal"][is-open="true"]')).toHaveLength(0)

    resolveUser({ data: { user: { id: 'u1' } }, error: null })
    await flushPromises()
    expect(w.findAll('[data-ion="IonModal"][is-open="true"]')).toHaveLength(1)
  })

  it('drops the preview when the product is not found', async () => {
    handOffProduct({ barcode: '4710', name: 'Gone', status: 'Halal' })
    const w = mountPage()
    await flushPromises()
    expect(w.find('h2.product-title').text()).toBe('Gone')

    resolveProduct({ data: null, error: null })
    await flushPromises()
    expect(w.find('h2.product-title').exists()).toBe(false)
  })
})
