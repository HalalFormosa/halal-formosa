import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import MerchantApplicationsView from '@/views/admin/MerchantApplicationsView.vue'
import MerchantRegistrationView from '@/views/store/MerchantRegistrationView.vue'

const { svc } = vi.hoisted(() => ({
  svc: {
    getPendingApplications: vi.fn(),
    getApplicationNotes: vi.fn(),
    getCommunityNames: vi.fn(),
    saveApplicationNote: vi.fn(),
    getUserApplication: vi.fn(),
    getManagedVerifiedCommunities: vi.fn(),
    submitApplication: vi.fn(),
  },
}))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: box, IonFooter: box, IonCard: box, IonCardHeader: box, IonCardTitle: box,
    IonCardSubtitle: box, IonCardContent: box, IonBadge: { template: '<span><slot /></span>' }, IonIcon: { template: '<i />' },
    IonInput: { template: '<input />' }, IonTextarea: { template: '<textarea />' }, IonSelect: box, IonSelectOption: box,
    IonList: box, IonItem: box, IonLabel: box, IonButtons: box, IonBackButton: box, IonTitle: box,
    IonCheckbox: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input type="checkbox" data-testid="checkbox" @change="$emit(\'update:modelValue\', $event.target.checked)" />' },
    IonButton: { props: ['disabled'], template: '<button type="button" :disabled="disabled"><slot /></button>' },
    onIonViewWillEnter: (cb: () => void) => { cb() },
    alertController: { create: vi.fn(async () => ({ present: vi.fn() })) },
    toastController: { create: vi.fn(async () => ({ present: vi.fn() })) },
  }
})
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/services/MerchantService', () => ({ MerchantService: svc }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@/composables/useNotifier', () => ({ useNotifier: () => ({ notifyEvent: vi.fn() }) }))
vi.mock('@/router', () => ({ default: { replace: vi.fn(), push: vi.fn() } }))
vi.mock('@/plugins/supabaseClient', () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }) }
  return { supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) }, from: () => q } }
})

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })
const HOUR = 3600000
const app = (id: string, hoursAgo: number, over: Record<string, unknown> = {}) => ({
  id, store_name: 'Shop ' + id, contact_phone: '+886912345678', status: 'pending', seller_type: 'business',
  created_at: new Date(Date.now() - hoursAgo * HOUR).toISOString(), ...over,
})

describe('admin seller applications', () => {
  beforeEach(() => {
    Object.values(svc).forEach(f => f.mockReset())
    svc.getCommunityNames.mockResolvedValue({ c1: 'NTU Muslim Society' })
  })
  const open = async () => {
    const v = mount(MerchantApplicationsView, { global: { plugins: [i18n()] } })
    await flushPromises()
    return v
  }

  it('flags an application waiting 48 hours or more that nobody contacted', async () => {
    svc.getPendingApplications.mockResolvedValue([app('a', 50), app('b', 10)])
    svc.getApplicationNotes.mockResolvedValue({})
    const v = await open()
    expect(v.find('[data-testid="overdue-a"]').exists()).toBe(true)
    expect(v.find('[data-testid="overdue-b"]').exists()).toBe(false)
    expect(v.text()).toContain('Waiting 10 h')
  })

  it('does not flag it once the team marked it contacted, and shows the private note', async () => {
    svc.getPendingApplications.mockResolvedValue([app('a', 80)])
    svc.getApplicationNotes.mockResolvedValue({ a: { application_id: 'a', contacted_at: new Date().toISOString(), note: 'Called, saw the halal certificate' } })
    const v = await open()
    expect(v.find('[data-testid="overdue-a"]').exists()).toBe(false)
    expect(v.find('[data-testid="contacted-a"]').exists()).toBe(false)
    expect(v.get('[data-testid="note-a"]').text()).toContain('saw the halal certificate')
  })

  it('shows the seller type and the community behind a community store', async () => {
    svc.getPendingApplications.mockResolvedValue([app('a', 1, { seller_type: 'community', community_id: 'c1' })])
    svc.getApplicationNotes.mockResolvedValue({})
    const v = await open()
    expect(v.get('[data-testid="type-a"]').text()).toBe('Community store')
    expect(v.text()).toContain('NTU Muslim Society')
  })

  it('saves the first contact time when the team marks it', async () => {
    svc.getPendingApplications.mockResolvedValue([app('a', 5)])
    svc.getApplicationNotes.mockResolvedValue({})
    svc.saveApplicationNote.mockResolvedValue(undefined)
    const v = await open()
    await v.get('[data-testid="contacted-a"]').trigger('click')
    expect(svc.saveApplicationNote).toHaveBeenCalledWith('a', expect.objectContaining({ contacted_at: expect.any(String) }))
  })
})

describe('seller registration type step', () => {
  beforeEach(() => {
    Object.values(svc).forEach(f => f.mockReset())
    svc.getUserApplication.mockResolvedValue(null)
  })
  const open = async (communities: { id: string; name: string }[] = []) => {
    svc.getManagedVerifiedCommunities.mockResolvedValue(communities)
    const v = mount(MerchantRegistrationView, { global: { plugins: [i18n()] } })
    await flushPromises()
    return v
  }
  const nextDisabled = (v: ReturnType<typeof mount>) => v.find('.next-btn').attributes('disabled') !== undefined

  it('starts on the type step, promises contact within 48 hours, and lets a business continue', async () => {
    const v = await open()
    expect(v.find('[data-testid="seller-type-step"]').exists()).toBe(true)
    expect(v.text()).toContain('within 2 days (48 hours)')
    expect(nextDisabled(v)).toBe(false)
  })

  it('needs the self-declaration before a home seller can continue', async () => {
    const v = await open()
    await v.get('[data-testid="seller-type-home"]').trigger('click')
    expect(v.find('[data-testid="self-declaration"]').exists()).toBe(true)
    expect(nextDisabled(v)).toBe(true)
    await v.get('[data-testid="checkbox"]').setValue(true)
    expect(nextDisabled(v)).toBe(false)
  })

  it('blocks a community store when the user manages no verified community', async () => {
    const v = await open([])
    await v.get('[data-testid="seller-type-community"]').trigger('click')
    expect(v.get('[data-testid="community-pick"]').text()).toContain('only be opened by a manager of a verified community')
    expect(nextDisabled(v)).toBe(true)
  })

  it('preselects the only community the user manages', async () => {
    const v = await open([{ id: 'c1', name: 'NTU Muslim Society' }])
    await v.get('[data-testid="seller-type-community"]').trigger('click')
    expect(nextDisabled(v)).toBe(false)
  })
})
