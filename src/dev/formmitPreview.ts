// PREVIEW ONLY: the real FORMMIT community page with their courses, articles and sample events, in Indonesian,
// as it could look after FORMMIT takes it over. Open /dev/komunitas/formmit. Nothing is written.
import { EventsService } from '@/services/EventsService'
import { setAppLocale } from '@/i18n'
import type { EventListItem } from '@/types/Events'

const SLUG = 'formmit-forum-mahasiswa-muslim-indonesia-di-taiwan-46524'
const active = () => window.location.pathname.startsWith('/dev/komunitas/')

function event(n: number, days: number, hour: number, data: Partial<EventListItem>): EventListItem {
  const start = new Date()
  start.setDate(start.getDate() + days)
  start.setHours(hour, 0, 0, 0)
  return {
    id: `contoh-${n}`, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + 2 * 3600000).toISOString(),
    location_id: null, lat: null, lng: null, audience: 'mixed', food: 'byo', fee_text: 'Gratis', prayer_break: null, ...data,
  } as EventListItem
}

const events = () => [
  event(1, 9, 14, { title: 'Contoh: Kajian bulanan mahasiswa Muslim', category: 'study', venue_text: 'Taipei (lokasi contoh)' }),
  event(2, 16, 10, { title: 'Contoh: Silaturahmi dan penyambutan mahasiswa baru', category: 'social', food: 'halal_certified', venue_text: 'Taichung (lokasi contoh)' }),
]

let installed = false

export async function installFormmitPreview() {
  await setAppLocale('id', false)
  if (installed) return
  installed = true
  const real = { ...EventsService }

  Object.assign(EventsService, {
    async getCommunity(slug: string) {
      if (!active()) return real.getCommunity(slug)
      const page = await real.getCommunity(SLUG)
      return page && {
        ...page,
        about: 'Forum Mahasiswa Muslim Indonesia di Taiwan. Wadah bagi mahasiswa Muslim Indonesia di seluruh Taiwan untuk bekerja sama dan bertumbuh, dengan kegiatan belajar Al-Quran, kursus, dan berita Islam.',
        is_managed: true, can_manage: false, is_following: false,
      }
    },
    listPosts: (id: string) => (active() ? Promise.resolve([]) : real.listPosts.call(EventsService, id)),
    listEvents: (filter: Parameters<typeof real.listEvents>[0]) => (active() ? Promise.resolve(events()) : real.listEvents.call(EventsService, filter)),
    recordCommunityView: (id: string) => { if (!active()) real.recordCommunityView(id) },
    recordCommunityClick: (...args: Parameters<typeof real.recordCommunityClick>) => { if (!active()) real.recordCommunityClick(...args) },
    follow: (id: string) => (active() ? Promise.resolve(null) : real.follow(id)),
    unfollow: (id: string) => (active() ? Promise.resolve(null) : real.unfollow(id)),
  })
}
