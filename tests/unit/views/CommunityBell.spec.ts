import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import CommunityView from '@/views/community/CommunityView.vue'
import { EventsService } from '@/services/EventsService'

const { push, showError, perm, dismissRole, toast } = vi.hoisted(() => ({
  push: vi.fn(), showError: vi.fn(), perm: vi.fn(), dismissRole: { value: 'cancel' }, toast: vi.fn(),
}))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: { template: '<i />' }, IonIcon: { template: '<i />' },
    IonButton: { props: ['disabled'], template: '<button type="button" :disabled="disabled" v-bind="$attrs"><slot /></button>' },
    onIonViewWillEnter: (cb: () => void) => { cb() },
    alertController: { create: vi.fn(async () => ({ present: vi.fn(), onDidDismiss: async () => ({ role: dismissRole.value }) })) },
    toastController: { create: vi.fn(async (o: unknown) => { toast(o); return { present: vi.fn() } }) },
  }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { slug: 'ntu-msa' }, fullPath: '/community/ntu-msa' }),
  useRouter: () => ({ push, replace: vi.fn() }),
}))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/events/CommunityPostsRow.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/learn/CommunityLearnSection.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/composables/useEventsUi', () => ({ useEventsUi: () => ({ showError, toast: vi.fn() }), formatEventWhen: () => '' }))
vi.mock('@/composables/usePushPermission', () => ({ ensurePushPermission: () => perm() }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: 'u1' } } } })) } } }))

const community = (o: object) => ({
  id: 'c1', slug: 'ntu-msa', name: 'NTU MSA', type: 'student_association', city: 'Taipei', campus: null, languages: [], about: null,
  instagram_url: null, line_url: null, website: null, facebook_url: null, logo_url: null, teacher_name: null, status: 'verified',
  follower_count: 3, is_following: false, can_manage: false, is_managed: false, my_claim_status: null, ...o,
})

describe('community bell', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    push.mockReset(); showError.mockReset(); perm.mockReset(); toast.mockReset()
    dismissRole.value = 'cancel'
    vi.spyOn(EventsService, 'listEvents').mockResolvedValue([] as never)
    vi.spyOn(EventsService, 'recordCommunityView').mockImplementation(() => undefined as never)
  })
  const open = async (c: object, bell = false) => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community(c) as never)
    vi.spyOn(EventsService, 'getCommunityNotify').mockResolvedValue(bell)
    const v = mount(CommunityView, { global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] } })
    await flushPromises()
    return v
  }

  it('shows no bell until the person follows', async () => {
    const v = await open({ is_following: false })
    expect(v.find('[data-testid="bell-btn"]').exists()).toBe(false)
  })

  it('shows the bell after following, off by default', async () => {
    const v = await open({ is_following: true }, false)
    expect(v.find('[data-testid="bell-btn"]').attributes('aria-label')).toBe('Notifications off. Tap to turn on.')
  })

  it('asks right after a follow, and "Not now" leaves the bell off', async () => {
    const follow = vi.spyOn(EventsService, 'follow').mockResolvedValue(null as never)
    const notify = vi.spyOn(EventsService, 'setCommunityNotify').mockResolvedValue(true as never)
    const v = await open({ is_following: false })
    await v.get('[data-testid="follow-btn"]').trigger('click')
    await flushPromises()
    expect(follow).toHaveBeenCalledWith('c1')
    expect(notify).not.toHaveBeenCalled()
    expect(v.find('[data-testid="bell-btn"]').attributes('aria-label')).toBe('Notifications off. Tap to turn on.')
  })

  it('"Yes, notify me" asks the phone for permission and saves the bell on', async () => {
    dismissRole.value = 'confirm'
    perm.mockResolvedValue('granted')
    vi.spyOn(EventsService, 'follow').mockResolvedValue(null as never)
    const notify = vi.spyOn(EventsService, 'setCommunityNotify').mockResolvedValue(true as never)
    const v = await open({ is_following: false })
    await v.get('[data-testid="follow-btn"]').trigger('click')
    await flushPromises()
    expect(perm).toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('c1', true)
    expect(v.find('[data-testid="bell-btn"]').attributes('aria-label')).toBe('Notifications on. Tap to turn off.')
  })

  it('does not turn the bell on, and says why, when the phone refuses notifications', async () => {
    perm.mockResolvedValue('denied')
    const notify = vi.spyOn(EventsService, 'setCommunityNotify').mockResolvedValue(true as never)
    const v = await open({ is_following: true }, false)
    await v.get('[data-testid="bell-btn"]').trigger('click')
    await flushPromises()
    expect(notify).not.toHaveBeenCalled()
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('turned off for Halal Formosa') }))
    expect(v.find('[data-testid="bell-btn"]').attributes('aria-label')).toBe('Notifications off. Tap to turn on.')
  })

  it('turns the bell off without asking the phone for anything', async () => {
    const notify = vi.spyOn(EventsService, 'setCommunityNotify').mockResolvedValue(true as never)
    const v = await open({ is_following: true }, true)
    await v.get('[data-testid="bell-btn"]').trigger('click')
    await flushPromises()
    expect(perm).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith('c1', false)
  })
})
