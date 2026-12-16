import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventFormView from '@/views/community/EventFormView.vue'
import { EventsService } from '@/services/EventsService'

const { rpc, route } = vi.hoisted(() => ({ rpc: vi.fn(), route: { params: {} as Record<string, string> } }))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  const input = { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: box, IonIcon: { template: '<i />' }, IonSelect: box, IonSelectOption: box,
    IonButton: { template: '<button type="button"><slot /></button>' }, IonInput: input, IonTextarea: input,
    onIonViewWillEnter: (cb: () => void) => { cb() },
    alertController: { create: vi.fn(async () => ({ present: vi.fn() })) },
    toastController: { create: vi.fn(async () => ({ present: vi.fn() })) },
  }
})
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { rpc, storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) } } }))

const community = { id: 'c1', slug: 'ntu', name: 'NTU MSA', type: 'student_association', can_manage: true, teacher_name: null }
const open = async () => {
  const v = mount(EventFormView, { global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] } })
  await flushPromises()
  return v
}
const picked = (v: Awaited<ReturnType<typeof open>>) => v.findAll('.cats [aria-checked="true"]').map(b => b.text())
type Vm = { form: Record<string, unknown>; canSave: boolean; save: (submit: boolean) => Promise<void> }

describe('event category on the form', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    rpc.mockReset().mockResolvedValue({ data: 'e1', error: null })
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community as never)
    vi.spyOn(EventsService, 'communityBasics').mockResolvedValue(community as never)
  })

  it('must be chosen for a new event, and is saved with it', async () => {
    route.params = { slug: 'ntu' }
    const v = await open()
    const vm = v.vm as unknown as Vm
    Object.assign(vm.form, { title: 'Weekly kajian', venueText: 'Room 1', startsAt: '2099-01-03T02:00:00Z', endsAt: '2099-01-03T03:00:00Z' })
    await flushPromises()
    expect(picked(v)).toEqual([])
    expect(vm.canSave).toBe(false)
    await v.get('[data-testid="category-study"]').trigger('click')
    expect(picked(v)).toEqual(['Study circle'])
    expect(vm.canSave).toBe(true)
    await vm.save(false)
    expect(rpc).toHaveBeenCalledWith('save_event', expect.objectContaining({ p_category: 'study' }))
  })

  it('can still be changed once the event is approved', async () => {
    route.params = { id: 'e1' }
    vi.spyOn(EventsService, 'getEventForEdit').mockResolvedValue({
      id: 'e1', community_id: 'c1', status: 'approved', title: 'Bazaar', starts_at: '2099-01-03T02:00:00Z', ends_at: '2099-01-03T03:00:00Z',
      venue_text: 'Hall', category: 'bazaar', audience: 'mixed', languages: [], food: 'none', prayer_overlap: false,
    } as never)
    const v = await open()
    expect(picked(v)).toEqual(['Bazaar'])
    await v.get('[data-testid="category-food"]').trigger('click')
    expect(picked(v)).toEqual(['Food and iftar'])
  })
})
