import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventView from '@/views/community/EventView.vue'
import EventCard from '@/components/events/EventCard.vue'
import { EventsService } from '@/services/EventsService'

const rpc = vi.hoisted(() => vi.fn(async () => ({ data: 'e1', error: null })))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonSpinner: { template: '<i />' }, IonIcon: { template: '<i />' }, IonButton: box,
    onIonViewWillEnter: (cb: () => void) => { cb() },
    alertController: { create: vi.fn() },
    toastController: { create: vi.fn() },
  }
})
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: 'e1' }, fullPath: '/event/e1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/plugins/supabaseClient', () => ({
  supabase: {
    rpc,
    storage: { from: (bucket: string) => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://cdn/${bucket}/${path}` } }) }) },
  },
}))

const event = {
  id: 'e1', community_id: 'c1', title: 'Community Iftar', description: null, starts_at: new Date(Date.now() + 86400000).toISOString(),
  ends_at: new Date(Date.now() + 90000000).toISOString(), venue_text: 'Hall', audience: 'mixed', languages: ['en'], food: 'none', fee_text: null,
  prayer_break: null, teacher_name: null, status: 'approved', is_weekly: false, cancel_reason: null, cover_path: 'c1/poster.jpg' as string | null,
  community: { id: 'c1', slug: 'ntu', name: 'NTU MSA', type: 'student_association', logo_url: null },
}

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })

async function mountView(cover_path: string | null) {
  vi.spyOn(EventsService, 'getEvent').mockResolvedValue({ ...event, cover_path } as never)
  const v = mount(EventView, { global: { plugins: [i18n()], stubs: { 'router-link': { template: '<a><slot /></a>' } } } })
  await flushPromises()
  return v
}

describe('organizer shortcuts on the event page', () => {
  const open = async (funnel: unknown, status = 'approved') => {
    vi.restoreAllMocks()
    vi.spyOn(EventsService, 'getCounts').mockResolvedValue({ going: 0, interested: 0, my_status: null, my_show_name: null })
    vi.spyOn(EventsService, 'eventSponsor').mockResolvedValue(null)
    vi.spyOn(EventsService, 'recordView').mockResolvedValue(funnel as never)
    vi.spyOn(EventsService, 'getEvent').mockResolvedValue({
      ...event, status, starts_at: new Date(Date.now() + 86400000).toISOString(), ends_at: new Date(Date.now() + 90000000).toISOString(),
    } as never)
    const v = mount(EventView, { global: { plugins: [i18n()], stubs: { 'router-link': { template: '<a><slot /></a>' } } } })
    await flushPromises()
    return v
  }
  const stats = { viewers: 0, views: 0, interested: 0, going: 0, checked_in: 0 }
  const ids = (v: Awaited<ReturnType<typeof open>>) => ['manage-edit', 'manage-door', 'manage-insights', 'manage-community'].filter((id) => v.find(`[data-testid="${id}"]`).exists())

  it('gives the organizer Edit, Door and Manage, and Insights once it has started', async () => {
    expect(ids(await open(stats))).toEqual(['manage-edit', 'manage-door', 'manage-community'])
  })

  it('shows nothing to everyone else', async () => {
    expect((await open(null)).find('[data-testid="event-manage"]').exists()).toBe(false)
  })

  it('offers no Edit or Door for a cancelled event', async () => {
    expect(ids(await open(stats, 'cancelled'))).toEqual(['manage-community'])
  })
})

describe('check-in button on the event page', () => {
  it('appears when the door opens and stays for an hour after the end', async () => {
    vi.restoreAllMocks()
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(2026, 11, 19, 9, 0) })
    try {
      vi.spyOn(EventsService, 'getCounts').mockResolvedValue({ going: 0, interested: 0, my_status: null, my_show_name: null })
      vi.spyOn(EventsService, 'eventSponsor').mockResolvedValue(null)
      vi.spyOn(EventsService, 'getEvent').mockResolvedValue({
        ...event, starts_at: new Date(2026, 11, 19, 10, 0).toISOString(), ends_at: new Date(2026, 11, 19, 18, 0).toISOString(),
      } as never)
      const v = mount(EventView, { global: { plugins: [i18n()], stubs: { 'router-link': { template: '<a><slot /></a>' } } } })
      await flushPromises()
      const button = () => v.find('[data-testid="check-in"]').exists()
      const until = async (h: number, m: number) => { await vi.advanceTimersByTimeAsync(new Date(2026, 11, 19, h, m).getTime() - Date.now()) }
      expect(button()).toBe(false)
      await until(9, 31)
      expect(button()).toBe(true)
      await until(18, 30)
      expect(button()).toBe(true)
      expect(v.find('[data-testid="rsvp-going"]').exists()).toBe(false)
      await until(19, 1)
      expect(button()).toBe(false)
      v.unmount()
    } finally { vi.useRealTimers() }
  })
})

describe('event cover poster', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    vi.spyOn(EventsService, 'getCounts').mockResolvedValue({ going: 0, interested: 0, my_status: null, my_show_name: null })
    vi.spyOn(EventsService, 'eventSponsor').mockResolvedValue(null)
  })

  it('shows the poster on the event page with alt text', async () => {
    const img = (await mountView('c1/poster.jpg')).get('[data-testid="event-cover"]')
    expect(img.attributes('src')).toBe('https://cdn/event-covers/c1/poster.jpg')
    expect(img.attributes('alt')).toBe('Poster for Community Iftar')
  })

  it('keeps the placeholder when there is no cover', async () => {
    const v = await mountView(null)
    expect(v.find('[data-testid="event-cover"]').exists()).toBe(false)
    expect(v.find('.cover').exists()).toBe(true)
  })

  it('falls back to the placeholder when the image fails to load', async () => {
    const v = await mountView('c1/gone.jpg')
    await v.get('[data-testid="event-cover"]').trigger('error')
    expect(v.find('[data-testid="event-cover"]').exists()).toBe(false)
    expect(v.find('.cover').exists()).toBe(true)
  })

  it('shows a decorative thumbnail on a card only when there is a cover', () => {
    const card = (cover_path: string | null) =>
      mount(EventCard, { props: { event: { ...event, cover_path } as never }, global: { plugins: [i18n()] } })
    expect(card('c1/poster.jpg').get('img.thumb').attributes('alt')).toBe('')
    expect(card(null).find('img.thumb').exists()).toBe(false)
  })

  it('sends the existing cover back when the organizer saves, so it is not wiped or refused', async () => {
    await EventsService.saveEvent({ id: 'e1', communityId: 'c1', title: 'T', coverPath: 'c1/poster.jpg' } as never)
    expect(rpc).toHaveBeenCalledWith('save_event', expect.objectContaining({ p_cover_path: 'c1/poster.jpg' }))
  })
})
