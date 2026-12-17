import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import CommunityView from '@/views/community/CommunityView.vue'
import CommunityClaimView from '@/views/community/CommunityClaimView.vue'
import { EventsService } from '@/services/EventsService'

const push = vi.hoisted(() => vi.fn())
const showError = vi.hoisted(() => vi.fn())
vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: { template: '<i />' }, IonIcon: { template: '<i />' },
    IonButton: { props: ['disabled'], template: '<button :disabled="disabled" v-bind="$attrs"><slot /></button>' },
    IonInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" v-bind="$attrs" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
    IonTextarea: { props: ['modelValue'], emits: ['update:modelValue'], template: '<textarea :value="modelValue" v-bind="$attrs" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
    onIonViewWillEnter: (cb: () => void) => { cb() },
  }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { slug: 'ntu-msa' }, fullPath: '/community/ntu-msa' }),
  useRouter: () => ({ push, replace: vi.fn() }),
}))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/events/CommunityPostsRow.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/composables/useEventsUi', () => ({ useEventsUi: () => ({ showError, toast: vi.fn() }), formatEventWhen: () => '' }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: { getSession: vi.fn() } } }))

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })
const community = (o: object) => ({
  id: 'c1', slug: 'ntu-msa', name: 'NTU MSA', type: 'student_association', city: 'Taipei', campus: null, languages: [], about: null,
  instagram_url: null, line_url: null, website: null, facebook_url: null, logo_url: null, teacher_name: null, status: 'verified',
  follower_count: 0, is_following: false, can_manage: false, is_managed: false, my_claim_status: null, ...o,
})

describe('community page ownership', () => {
  beforeEach(() => { push.mockReset(); showError.mockReset(); vi.spyOn(EventsService, 'listEvents').mockResolvedValue([] as never) })

  it('hides Verified and offers a claim when no real account manages the page', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({}) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="verified-badge"]').exists()).toBe(false)
    await w.find('[data-testid="claim-btn"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/community/ntu-msa/claim')
  })

  it('shows Verified and no claim card once someone manages it', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ is_managed: true }) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="verified-badge"]').exists()).toBe(true)
    expect(w.find('[data-testid="claim-card"]').exists()).toBe(false)
  })

  it('shows a waiting note instead of the button while a claim is pending', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ my_claim_status: 'pending' }) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="claim-btn"]').exists()).toBe(false)
    expect(w.find('[data-testid="claim-card"]').text()).toContain('under review')
  })
})

describe('claim form', () => {
  it('sends the claim and shows the code to post', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({}) as never)
    const submit = vi.spyOn(EventsService, 'submitClaim').mockResolvedValue('HF-ABC123')
    const w = mount(CommunityClaimView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="claim-submit"]').attributes('disabled')).toBeDefined()
    await w.find('[data-testid="claim-role"]').setValue('President')
    await w.find('[data-testid="claim-contact"]').setValue('me@example.com')
    await w.find('[data-testid="claim-submit"]').trigger('click')
    await flushPromises()
    expect(submit).toHaveBeenCalledWith('c1', 'President', 'me@example.com', '', [])
    expect(w.find('[data-testid="claim-code"]').text()).toBe('HF-ABC123')
  })

  it('shows the server error when the claim is refused', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({}) as never)
    const err = new Error('claim_pending')
    vi.spyOn(EventsService, 'submitClaim').mockRejectedValue(err)
    const w = mount(CommunityClaimView, { global: { plugins: [i18n()] } })
    await flushPromises()
    await w.find('[data-testid="claim-role"]').setValue('Admin')
    await w.find('[data-testid="claim-contact"]').setValue('0912')
    await w.find('[data-testid="claim-submit"]').trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith(err)
    expect(w.find('[data-testid="claim-code"]').exists()).toBe(false)
  })
})

describe('community reach tracking', () => {
  beforeEach(() => { vi.spyOn(EventsService, 'listEvents').mockResolvedValue([] as never) })

  it('records one page view and counts link taps for visitors', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ instagram_url: 'https://instagram.com/x', website: 'https://x.org' }) as never)
    const view = vi.spyOn(EventsService, 'recordCommunityView').mockImplementation(() => undefined)
    const click = vi.spyOn(EventsService, 'recordCommunityClick').mockImplementation(() => undefined)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(view).toHaveBeenCalledWith('c1')
    const links = w.findAll('.links a')
    await links[0].trigger('click')
    await links[1].trigger('click')
    expect(click).toHaveBeenCalledWith('c1', 'instagram')
    expect(click).toHaveBeenCalledWith('c1', 'website')
  })

  it('does not count the organizers themselves', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ can_manage: true, is_managed: true, website: 'https://x.org' }) as never)
    const view = vi.spyOn(EventsService, 'recordCommunityView').mockImplementation(() => undefined)
    const click = vi.spyOn(EventsService, 'recordCommunityClick').mockImplementation(() => undefined)
    view.mockClear(); click.mockClear()
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    await w.find('.links a').trigger('click')
    expect(view).not.toHaveBeenCalled()
    expect(click).not.toHaveBeenCalled()
  })
})
