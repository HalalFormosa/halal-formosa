import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import AddPlaceView from '@/views/explore/AddPlaceView.vue'

// In-memory stand-in for the database: nothing here talks to a real Supabase project.
const db = vi.hoisted(() => ({
  inserts: [] as any[],
  updates: [] as any[],
  insertError: null as null | { message: string },
  existing: null as any,
  role: 'user',
}))
const ui = vi.hoisted(() => ({
  willEnter: [] as Array<() => unknown>,
  params: {} as Record<string, string>,
  replace: vi.fn(),
  awardScanBonus: vi.fn(),
  awardAndCelebrate: vi.fn(),
  notifyEvent: vi.fn(),
}))

vi.mock('@/plugins/supabaseClient', () => {
  const query = (table: string) => {
    let result: any = { data: table === 'location_types' ? [{ id: 1, name: 'Restaurant' }] : null, error: null }
    const q: any = {
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: () => q,
      insert: (rows: any[]) => {
        if (db.insertError) result = { data: null, error: db.insertError }
        else {
          db.inserts.push(rows[0])
          result = { data: { id: db.inserts.length }, error: null }
        }
        return q
      },
      update: (row: any) => {
        db.updates.push(row)
        result = { data: null, error: null }
        return q
      },
      single: async () => (table === 'user_roles' ? { data: { role: db.role }, error: null } : result),
      maybeSingle: async () => ({ data: db.existing, error: null }),
      then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
    }
    return q
  }
  return {
    supabase: {
      auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'u@example.test' } } }) },
      from: query,
      rpc: async () => ({ data: [], error: null }),
      storage: {
        from: () => ({
          upload: async () => ({ error: null }),
          remove: async () => ({ error: null }),
          getPublicUrl: (path: string) => ({ data: { publicUrl: `https://img.test/${path}` } }),
        }),
      },
    },
  }
})

vi.mock('@ionic/vue', async () => {
  const { defineComponent, h } = await import('vue')
  const box = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) })
  const names = [
    'IonPage', 'IonHeader', 'IonToolbar', 'IonTitle', 'IonContent', 'IonItem', 'IonInput', 'IonSelect',
    'IonSelectOption', 'IonToast', 'IonSpinner', 'IonButtons', 'IonBackButton', 'IonCard', 'IonCardContent',
    'IonLabel', 'IonIcon', 'IonSkeletonText', 'IonCheckbox', 'IonList', 'IonText', 'IonTextarea', 'IonChip',
    'IonToggle', 'IonListHeader', 'IonModal', 'IonSearchbar',
  ]
  return {
    ...Object.fromEntries(names.map((n) => [n, box])),
    IonButton: defineComponent({
      props: ['disabled'],
      setup: (props, { slots }) => () => h('button', { type: 'button', disabled: props.disabled }, slots.default?.()),
    }),
    onIonViewWillEnter: (fn: () => unknown) => ui.willEnter.push(fn),
  }
})
vi.mock('vue-router', () => ({
  useRouter: () => ({ replace: ui.replace, back: vi.fn() }),
  useRoute: () => ({ params: ui.params, fullPath: '/explore/add' }),
}))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/OpeningHoursEditor.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/plugins/googleMapsLoader', () => ({
  default: {
    importLibrary: async () => ({
      Map: class {
        addListener() { return { remove() {} } }
        panTo() {}
        setZoom() {}
        setCenter() {}
      },
      PinElement: class { element = document.createElement('div') },
      AdvancedMarkerElement: class {},
    }),
  },
}))
vi.mock('@capacitor/camera', () => ({ Camera: {}, CameraResultType: {}, CameraSource: {} }))
vi.mock('@/composables/useCameraRestore', () => ({
  saveCameraDraft: vi.fn(),
  clearCameraDraft: vi.fn(),
  consumeCameraRestore: async () => null,
}))
vi.mock('@/composables/usePoints', () => ({ usePoints: () => ({ awardAndCelebrate: ui.awardAndCelebrate }) }))
vi.mock('@/composables/useNotifier', () => ({ useNotifier: () => ({ notifyEvent: ui.notifyEvent }) }))
vi.mock('@/composables/useScanQuotaReward', () => ({
  awardScanBonus: ui.awardScanBonus,
  isContributionLimitReached: async () => false,
}))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))

let view: ReturnType<typeof mount>

async function openView() {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en }, missingWarn: false, fallbackWarn: false })
  view = mount(AddPlaceView, { attachTo: document.body, global: { plugins: [i18n] } })
  await flushPromises()
  await vi.advanceTimersByTimeAsync(3500) // map "ready" fallback + init flag
  return view
}

const state = () => view.vm.$.setupState as any
const text = (key: string) => (view.vm as any).$t(key) as string

function fillForm() {
  Object.assign(state().form, { name: 'Test Canteen', type_id: 1, address: '1 Test Road, Taipei', image: 'https://img.test/a.jpg' })
  state().currentStep = 2
}

const saveButton = () => view.findAll('button').find((b) => b.attributes('style')?.includes('56px'))!

async function save() {
  await saveButton().trigger('click')
  await flushPromises()
}

async function reenter() {
  for (const hook of ui.willEnter) await hook()
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  db.inserts.length = 0
  db.updates.length = 0
  db.insertError = null
  db.existing = null
  db.role = 'user'
  ui.willEnter.length = 0
  ui.params = {}
  vi.clearAllMocks()
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (_ok: unknown, fail: (e: Error) => void) => fail(new Error('denied')) },
  })
  vi.stubGlobal('google', {
    maps: {
      event: { addListenerOnce: vi.fn() },
      Geocoder: class { geocode(_q: unknown, done: (r: unknown[], s: string) => void) { done([], 'ZERO_RESULTS') } },
    },
  })
})

afterEach(() => {
  view.unmount()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Add Place saves a place only once', () => {
  it('ignores a second tap while the first save is running', async () => {
    await openView()
    fillForm()
    await flushPromises()
    saveButton().trigger('click')
    saveButton().trigger('click')
    await flushPromises()
    expect(db.inserts).toHaveLength(1)
  })

  it('keeps Save disabled after a successful create, so nothing is saved or awarded twice', async () => {
    await openView()
    fillForm()
    await flushPromises()
    await save()
    expect(saveButton().attributes('disabled')).toBeDefined()

    await state().submitPlace() // e.g. a tap that was already queued
    await flushPromises()
    expect(db.inserts).toHaveLength(1)
    expect(ui.awardScanBonus).toHaveBeenCalledTimes(1)
    expect(ui.awardAndCelebrate).toHaveBeenCalledTimes(1)
  })

  it('opens empty on the first step the next time', async () => {
    await openView()
    fillForm()
    state().form.phone = '0912'
    state().tagInput = 'cheap'
    await flushPromises()
    await save()
    await vi.advanceTimersByTimeAsync(600)
    expect(ui.replace).toHaveBeenCalledWith('/explore')

    await reenter()
    expect(state().currentStep).toBe(0)
    expect(state().form).toMatchObject({ name: '', type_id: null, image: null, phone: '', tags: [] })
    expect(state().form.address).toBeFalsy()
    await state().submitPlace()
    await flushPromises()
    expect(db.inserts).toHaveLength(1)
  })

  it('can add another place after reopening', async () => {
    await openView()
    fillForm()
    await flushPromises()
    await save()
    await reenter()
    fillForm()
    await flushPromises()
    expect(saveButton().attributes('disabled')).toBeUndefined()
    await save()
    expect(db.inserts).toHaveLength(2)
  })

  it('still redirects, and stays locked, when a step after the insert fails', async () => {
    ui.awardAndCelebrate.mockRejectedValueOnce(new Error('offline'))
    await openView()
    fillForm()
    await flushPromises()
    await save()
    await vi.advanceTimersByTimeAsync(600)
    expect(ui.replace).toHaveBeenCalledWith('/explore')
    expect(saveButton().attributes('disabled')).toBeDefined()
  })

  it('keeps the entered values and allows retrying after a failed save', async () => {
    db.insertError = { message: 'network down' }
    await openView()
    fillForm()
    await flushPromises()
    await save()
    await reenter()
    expect(state().form.name).toBe('Test Canteen')
    expect(state().currentStep).toBe(2)
    expect(saveButton().attributes('disabled')).toBeUndefined()

    db.insertError = null
    await save()
    expect(db.inserts).toHaveLength(1)
  })

  it('leaves editing as it was: Save stays usable and the form keeps its values', async () => {
    ui.params = { id: '7' }
    db.existing = { id: 7, name: 'Old Name', lat: 25, lng: 121.5, address: 'Somewhere 12345', image: 'https://img.test/a.jpg', type_id: 1 }
    await openView()
    state().currentStep = 2
    await flushPromises()
    await save()
    await reenter()
    expect(db.updates).toHaveLength(1)
    expect(db.inserts).toHaveLength(0)
    expect(state().form.name).toBe('Old Name')
    expect(saveButton().attributes('disabled')).toBeUndefined()
  })
})

describe('Every new place waits for review', () => {
  it.each(['user', 'admin'])('saves a place added by a %s unpublished and asks for a review', async (role) => {
    db.role = role
    await openView()
    fillForm()
    await flushPromises()
    expect(view.text()).toContain(text('addPlace.reviewNotice'))
    expect(view.text()).not.toContain(text('admin.master.published'))
    await save()
    expect(db.inserts[0]).toMatchObject({ approved: false, created_by: 'u1' })
    expect(ui.notifyEvent.mock.calls.map(([type]) => type)).toEqual(['location_needs_review'])
    expect(state().toast.message).toBe(text('ui.addPlace.placeSubmittedAndAwaitingApproval'))
  })

  it('still lets an admin publish or unpublish an existing place', async () => {
    db.role = 'admin'
    ui.params = { id: '7' }
    db.existing = { id: 7, name: 'Old Name', lat: 25, lng: 121.5, address: 'Somewhere 12345', image: 'https://img.test/a.jpg', type_id: 1, approved: true }
    await openView()
    state().currentStep = 2
    await flushPromises()
    expect(view.text()).toContain(text('admin.master.published'))
    await save()
    expect(db.updates[0]).toMatchObject({ approved: true, approved_by: 'u1' })
  })
})
