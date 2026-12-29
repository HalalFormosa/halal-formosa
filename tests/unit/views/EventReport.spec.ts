import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventView from '@/views/community/EventView.vue'
import { EventsService } from '@/services/EventsService'

const EVENT = '3f2b6c1e-9a47-4d0b-8c55-1e2f3a4b5c6d'
const ui = vi.hoisted(() => ({ reason: 'scam' as string | null, alerts: [] as any[], replace: vi.fn(), toasts: [] as string[], signedIn: true }))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: { template: '<i />' }, IonIcon: { template: '<i />' },
    IonButton: { props: ['disabled'], template: '<button type="button" :disabled="disabled"><slot /></button>' },
    onIonViewWillEnter: (cb: () => void) => { cb() },
    alertController: {
      create: vi.fn(async (o: any) => {
        ui.alerts.push(o)
        return { present: () => { if (ui.reason === null) o.buttons.find((b: any) => b.role === 'cancel').handler(); else o.buttons.find((b: any) => b.role !== 'cancel').handler(ui.reason) } }
      }),
    },
    toastController: { create: vi.fn(async (o: any) => { ui.toasts.push(o.message); return { present: vi.fn() } }) },
  }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: EVENT }, fullPath: `/event/${EVENT}` }),
  useRouter: () => ({ push: vi.fn(), replace: ui.replace }),
}))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/plugins/supabaseClient', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: ui.signedIn ? { user: { id: 'u' } } : null } }) } },
}))

const event = {
  id: EVENT, community_id: 'c1', title: 'Community Iftar', description: null, starts_at: new Date(Date.now() + 86400000).toISOString(),
  ends_at: new Date(Date.now() + 90000000).toISOString(), venue_text: 'Hall', audience: 'mixed', languages: ['en'], food: 'none', fee_text: null,
  prayer_break: null, teacher_name: null, status: 'approved', is_weekly: false, cancel_reason: null,
  community: { id: 'c1', slug: 'ntu', name: 'NTU MSA', type: 'student_association', logo_url: null },
}

function mountView() {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
  return mount(EventView, { global: { plugins: [i18n], stubs: { 'router-link': { template: '<a><slot /></a>' } } } })
}

describe('EventView: report and sponsor', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    ui.reason = 'scam'; ui.alerts.length = 0; ui.toasts.length = 0; ui.replace.mockClear(); ui.signedIn = true
    vi.spyOn(EventsService, 'getEvent').mockResolvedValue(event as never)
    vi.spyOn(EventsService, 'getCounts').mockResolvedValue({ going: 1, interested: 0, my_status: null, my_show_name: null })
    vi.spyOn(EventsService, 'eventSponsor').mockResolvedValue(null)
  })

  it('offers the four reasons and sends the chosen one', async () => {
    const send = vi.spyOn(EventsService, 'reportEvent').mockResolvedValue({ reported: true, hidden: false })
    const v = mountView()
    await flushPromises()
    await v.get('[data-testid="report-event"]').trigger('click')
    await flushPromises()
    expect(ui.alerts[0].inputs.map((i: any) => i.value)).toEqual(['not_islamic', 'unsafe', 'scam', 'wrong_details'])
    expect(send).toHaveBeenCalledWith(EVENT, 'scam', '')
    expect(ui.toasts[0]).toContain('We will look at it')
    expect(ui.replace).not.toHaveBeenCalled()
  })

  it('leaves the page when the report was the one that hid the event', async () => {
    vi.spyOn(EventsService, 'reportEvent').mockResolvedValue({ reported: true, hidden: true })
    const v = mountView()
    await flushPromises()
    await v.get('[data-testid="report-event"]').trigger('click')
    await flushPromises()
    expect(ui.replace).toHaveBeenCalledWith('/events')
  })

  it('sends nothing when the person cancels the dialog', async () => {
    ui.reason = null
    const send = vi.spyOn(EventsService, 'reportEvent').mockResolvedValue({ reported: true, hidden: false })
    const v = mountView()
    await flushPromises()
    await v.get('[data-testid="report-event"]').trigger('click')
    await flushPromises()
    expect(send).not.toHaveBeenCalled()
  })

  it('shows a friendly message when the daily report limit is hit', async () => {
    vi.spyOn(EventsService, 'reportEvent').mockRejectedValue(new Error('rate_limited'))
    const v = mountView()
    await flushPromises()
    await v.get('[data-testid="report-event"]').trigger('click')
    await flushPromises()
    expect(ui.toasts[0]).toContain('many reports today')
  })

  it('labels a sponsor on the event', async () => {
    vi.spyOn(EventsService, 'eventSponsor').mockResolvedValue({ name: 'Halal Bakery', logo_url: null, link_url: 'https://example.com' })
    const v = mountView()
    await flushPromises()
    expect(v.get('[data-testid="event-sponsor"]').text()).toBe('Sponsored by Halal Bakery')
  })
})
