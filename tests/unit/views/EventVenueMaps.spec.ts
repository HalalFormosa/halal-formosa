import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventView from '@/views/community/EventView.vue'
import { EventsService } from '@/services/EventsService'
import { venueMapsUrl } from '@/utils/mapsLink'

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
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { rpc: vi.fn(async () => ({ data: null, error: null })), storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: '' } }) }) } } }))

const base = {
  id: 'e1', community_id: 'c1', title: 'Iftar', description: null, starts_at: new Date(Date.now() + 86400000).toISOString(),
  ends_at: new Date(Date.now() + 90000000).toISOString(), venue_text: 'Hall', audience: 'mixed', languages: ['en'], food: 'none', fee_text: null,
  prayer_break: null, teacher_name: null, status: 'approved', is_weekly: false, cancel_reason: null, cover_path: null,
  community: { id: 'c1', slug: 'ntu', name: 'NTU MSA', type: 'student_association', logo_url: null },
}
const VENUE = 'Guanghua Commercial District 光華商圈, Taipei'

async function venueRow(extra: Record<string, unknown>) {
  vi.restoreAllMocks()
  vi.spyOn(EventsService, 'getCounts').mockResolvedValue({ going: 0, interested: 0, my_status: null, my_show_name: null })
  vi.spyOn(EventsService, 'eventSponsor').mockResolvedValue(null)
  vi.spyOn(EventsService, 'getEvent').mockResolvedValue({ ...base, ...extra } as never)
  const v = mount(EventView, {
    global: {
      plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })],
      stubs: { 'router-link': { props: ['to'], template: '<a data-link="router" :data-to="to"><slot /></a>' } },
    },
  })
  await flushPromises()
  return v.find('[data-testid="event-venue"]')
}

describe('venueMapsUrl', () => {
  it('uses the coordinates when both are saved', () => {
    expect(venueMapsUrl({ lat: 25.04, lng: 121.5, venue_text: VENUE })).toBe('https://www.google.com/maps/search/?api=1&query=25.04,121.5')
  })
  it('searches the encoded venue text when there are no coordinates', () => {
    expect(venueMapsUrl({ lat: null, lng: null, venue_text: `  ${VENUE} ` }))
      .toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(VENUE)}`)
  })
  it('gives no link for an empty venue', () => {
    expect(venueMapsUrl({ venue_text: '   ' })).toBe('')
    expect(venueMapsUrl({ venue_text: null })).toBe('')
  })
})

describe('venue row on the event page', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('coordinates: links to the lat,lng search', async () => {
    const row = await venueRow({ lat: 25.04, lng: 121.5, venue_text: VENUE })
    expect(row.attributes('href')).toBe('https://www.google.com/maps/search/?api=1&query=25.04,121.5')
    expect(row.text()).toContain('Open in Maps')
  })

  it('text only: links to the encoded text search in a new tab', async () => {
    const row = await venueRow({ venue_text: VENUE })
    expect(row.element.tagName).toBe('A')
    expect(row.attributes('href')).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(VENUE)}`)
    expect(row.attributes('target')).toBe('_blank')
    expect(row.text()).toContain('Open in Maps')
  })

  it('a listed place still opens its page, not Maps', async () => {
    const row = await venueRow({ location_id: 'loc1', venue_text: VENUE })
    expect(row.attributes('data-link')).toBe('router')
    expect(row.attributes('data-to')).toBe('/place/loc1')
    expect(row.attributes('href')).toBeUndefined()
  })
})
