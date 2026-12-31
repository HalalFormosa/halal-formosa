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
vi.mock('@/learn/CommunityLearnSection.vue', () => ({ default: { template: '<div />' } }))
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

describe('public viewer count', () => {
  beforeEach(() => { vi.spyOn(EventsService, 'listEvents').mockResolvedValue([] as never) })

  it('shows the 30-day viewers when the server sends them (50 or more)', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ public_viewers_30d: 120 }) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="community-viewers"]').text()).toBe('120 people viewed this page in the last 30 days')
  })

  it('shows nothing while the count is still small (the server sends null)', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ public_viewers_30d: null }) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="community-viewers"]').exists()).toBe(false)
  })
})

describe('official partner row', () => {
  beforeEach(() => { push.mockReset(); vi.spyOn(EventsService, 'listEvents').mockResolvedValue([] as never) })

  it('shows the partner and opens its page', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ partner: { id: 'p1', name: 'Taipei Grand Mosque', slug: 'taipei-grand-mosque', logo_url: 'https://cdn/logo.png', partner_type: 'halal_body' } }) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    const row = w.find('[data-testid="community-partner"]')
    expect(row.text()).toContain('Official partner')
    expect(row.text()).toContain('Taipei Grand Mosque')
    expect(row.find('img').attributes('src')).toBe('https://cdn/logo.png')
    await row.trigger('click')
    expect(push).toHaveBeenCalledWith('/partner/p1')
  })

  it('has no row without a partner', async () => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({ partner: null }) as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="community-partner"]').exists()).toBe(false)
  })
})

describe('venue of an event on the community page', () => {
  const VENUE = 'Guanghua Commercial District 光華商圈, Taipei'
  const ev = (id: string, o: object) => ({
    id, title: 'T', starts_at: '2026-12-19T05:00:00Z', ends_at: '2026-12-19T12:00:00Z', category: 'other', audience: 'mixed', food: 'none',
    fee_text: null, prayer_break: null, venue_text: VENUE, location_id: null, lat: null, lng: null, ...o,
  })
  const open = async (events: object[]) => {
    vi.spyOn(EventsService, 'getCommunity').mockResolvedValue(community({}) as never)
    vi.spyOn(EventsService, 'listEvents').mockResolvedValue(events as never)
    const w = mount(CommunityView, { global: { plugins: [i18n()], stubs: { 'router-link': { props: ['to'], template: '<a data-link="router" :data-to="to"><slot /></a>' } } } })
    await flushPromises()
    return w
  }

  it('text only: opens a Google Maps search in a new tab; coordinates win; a listed place opens its page; no text shows nothing', async () => {
    const w = await open([ev('a', {}), ev('b', { lat: 25.04, lng: 121.5 }), ev('c', { location_id: 7 }), ev('d', { venue_text: null })])
    const a = w.find('[data-testid="event-venue-a"]')
    expect(a.attributes('href')).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(VENUE)}`)
    expect(a.attributes('target')).toBe('_blank')
    expect(a.text()).toContain('Open in Maps')
    expect(w.find('[data-testid="event-venue-b"]').attributes('href')).toBe('https://www.google.com/maps/search/?api=1&query=25.04,121.5')
    const c = w.find('[data-testid="event-venue-c"]')
    expect(c.attributes('data-to')).toBe('/place/7')
    expect(c.attributes('href')).toBeUndefined()
    expect(w.find('[data-testid="event-venue-d"]').exists()).toBe(false)
  })
})
