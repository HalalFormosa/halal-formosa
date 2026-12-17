import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventInsightsView from '@/views/community/EventInsightsView.vue'
import CommunityManageView from '@/views/community/CommunityManageView.vue'

const { rpc, row, push } = vi.hoisted(() => ({ rpc: vi.fn(), row: { value: null as unknown }, push: vi.fn() }))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: box, IonIcon: { template: '<i />' }, IonRefresher: box, IonRefresherContent: box,
    IonButton: { template: '<button type="button"><slot /></button>' },
    onIonViewWillEnter: (cb: () => void) => { cb() },
    alertController: { create: vi.fn(async () => ({ present: vi.fn() })) },
    toastController: { create: vi.fn(async () => ({ present: vi.fn() })) },
  }
})
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'e1', slug: 'ntu' } }), useRouter: () => ({ push, replace: vi.fn() }) }))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/events/CommunityPostsManage.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/plugins/supabaseClient', () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row.value, error: null }) }
  return { supabase: { rpc: (name: string, args: unknown) => rpc(name, args), from: () => q } }
})

const HOUR = 3600000
const at = (h: number) => new Date(Date.now() + h * HOUR).toISOString()
const base = { going: 48, interested: 31, checked_in: 36, walkins: 7, show_up_rate: 69, new_attendees: 22, returning_attendees: 14, gender: { Male: 19, Female: 14, Unknown: '<5' }, deep: false }
const answers = (over: Record<string, unknown>) => rpc.mockImplementation(async (name: string) => {
  const a = over[name]
  return a instanceof Error ? { data: null, error: { message: a.message } } : { data: a ?? null, error: null }
})
const open = async (view: typeof EventInsightsView | typeof CommunityManageView) => {
  const v = mount(view as typeof EventInsightsView, { global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] } })
  await flushPromises()
  return v
}

describe('event insights page', () => {
  beforeEach(() => {
    rpc.mockReset()
    row.value = { id: 'e1', title: 'Iftar', starts_at: at(-200), ends_at: at(-198), community: { slug: 'ntu' } }
  })
  const ok = { record_event_view: { viewers: 260, views: 410, interested: 31, going: 48, checked_in: 36 }, get_event_attendance: { names: [], checked_in_privately: 36 } }

  it('shows reach and attendance, and says what Plus adds', async () => {
    answers({ ...ok, get_event_insights: base })
    const v = await open(EventInsightsView)
    expect(v.get('[data-testid="insights-reach"]').text()).toContain('260')
    expect(v.get('[data-testid="insights-attendance"]').text()).toContain('43')
    expect(v.text()).toContain('69% of those going showed up')
    expect(v.get('[data-testid="insights-gender"]').text()).toContain('Not set <5')
    expect(v.find('[data-testid="insights-plus"]').exists()).toBe(true)
    expect(v.find('[data-testid="insights-nationality"]').exists()).toBe(false)
  })

  it('shows 0 walk-ins when none were ever added', async () => {
    answers({ ...ok, get_event_insights: { ...base, checked_in: 0, walkins: null } })
    const v = await open(EventInsightsView)
    expect(v.findAll('[data-testid="insights-attendance"] b').map(b => b.text())).toEqual(['0', '0', '0'])
  })

  it('lists nationalities and ages for Plus, but never names a group under 5', async () => {
    answers({ ...ok, get_event_insights: { ...base, deep: true, nationality: { MY: 8, ID: 20, BN: '<5' }, age_bands: { '25_34': 9, '18_24': 21 } } })
    const v = await open(EventInsightsView)
    const nat = v.get('[data-testid="insights-nationality"]')
    expect(nat.findAll('li span').map(s => s.text())).toEqual(['Indonesia', 'Malaysia'])
    expect(v.text()).not.toContain('Brunei')
    expect(v.text()).toContain('Smaller groups have fewer than 5')
    expect(v.get('[data-testid="insights-age"]').findAll('li span').map(s => s.text())).toEqual(['18–24', '25–34'])
    expect(v.find('[data-testid="insights-plus"]').exists()).toBe(false)
  })

  it('keeps the reach numbers and explains it when the plan no longer covers the event', async () => {
    answers({ ...ok, get_event_insights: new Error('beyond_history_limit') })
    const v = await open(EventInsightsView)
    expect(v.find('[data-testid="insights-reach"]').exists()).toBe(true)
    expect(v.get('[data-testid="insights-problem"]').text()).toContain('no longer keeps')
  })
})

describe('community manage page', () => {
  const ev = (id: string, start: number) => ({ id, title: id, starts_at: at(start), ends_at: at(start + 2), status: 'approved', audience: 'mixed', is_weekly: true, going: 0 })
  const page = (totals: unknown) => ({
    get_community: { id: 'c1', slug: 'ntu', name: 'NTU', can_manage: true }, get_my_community_limits: { plan: 'free' }, get_my_event_sponsors: [],
    get_my_community_events: [ev('later', 200), ev('soon', 30), ev('recent', -50), ev('old', -300)], get_community_insights: totals,
  })

  it('puts the next event first, then past events with an insights button', async () => {
    answers(page({ followers: 120, new_followers_30d: 9, events_approved: 4, checked_in_total: 80 }))
    const v = await open(CommunityManageView)
    expect(v.findAll('[data-testid^="managed-"]').map(e => e.attributes('data-testid'))).toEqual(['managed-soon', 'managed-later', 'managed-recent', 'managed-old'])
    expect(v.get('[data-testid="manage-totals"]').text()).toContain('120')
    expect(v.find('[data-testid="insights-soon"]').exists()).toBe(false)
    expect(v.find('[data-testid="cancel-soon"]').exists()).toBe(true)
    expect(v.find('[data-testid="cancel-old"]').exists()).toBe(false)
    expect(v.get('[data-testid="managed-soon"]').text()).toContain('Published')
    expect(v.get('[data-testid="managed-old"]').text()).not.toContain('Published')
    await v.get('[data-testid="insights-old"]').trigger('click')
    expect(push).toHaveBeenCalledWith('/event/old/insights')
  })

  it('shows a weekly event as one card, with its other dates behind a button', async () => {
    const week = (id: string, start: number, status = 'approved') => ({ ...ev(id, start), series_id: 's1', status })
    answers({ ...page(null), get_my_community_events: [week('w4', 600, 'cancelled'), week('w3', 400), week('w2', 200), ev('single', 100), week('w1', 30)] })
    const v = await open(CommunityManageView)
    const cards = () => v.findAll('[data-testid^="managed-"]').map(e => e.attributes('data-testid')!.slice(8))
    expect(cards()).toEqual(['w1', 'single', 'w4']) // the cancelled week stays visible
    expect(v.get('[data-testid="dates-w1"]').text()).toBe('Show more dates (2)')
    await v.get('[data-testid="dates-w1"]').trigger('click')
    expect(cards()).toEqual(['w1', 'w2', 'w3', 'single', 'w4'])
    await v.get('[data-testid="dates-w3"]').trigger('click')
    expect(cards()).toEqual(['w1', 'single', 'w4'])
  })

  it('still opens for an admin, who may not see the totals', async () => {
    answers(page(new Error('not_allowed')))
    const v = await open(CommunityManageView)
    expect(v.find('[data-testid="manage-totals"]').exists()).toBe(false)
    expect(v.find('[data-testid="managed-soon"]').exists()).toBe(true)
  })
})
