import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'
import { EventsService } from '@/services/EventsService'
import type { EventListItem } from '@/types/Events'

/** Short tag for a pin: the weekday and day number, in the user's language ("Sat 7"). */
export function eventDayTag(startsAt: string, locale: string): string {
  const d = new Date(startsAt)
  return `${d.toLocaleDateString(locale, { weekday: 'short' })} ${d.getDate()}`
}

/** True while the event is running (the pin pulses). */
export function isHappeningNow(e: { starts_at: string; ends_at: string }, now = Date.now()): boolean {
  return new Date(e.starts_at).getTime() <= now && new Date(e.ends_at).getTime() >= now
}

export type EventRange = 'all' | 'week' | 'today'

/** Events that start before the range ends. The list only holds running and upcoming ones. */
export function eventsInRange<T extends { starts_at: string }>(list: T[], range: EventRange, now = new Date()): T[] {
  if (range === 'all') return list
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  if (range === 'week') end.setDate(end.getDate() + 6)
  return list.filter(e => new Date(e.starts_at).getTime() <= end.getTime())
}

export interface EventFilters { audience: string[]; food: string[]; language: string[] }
export const noEventFilters = (): EventFilters => ({ audience: [], food: [], language: [] })

/** Search by title, venue or host; within a filter group any choice matches, and every group must match. */
export function filterEvents(list: EventListItem[], query: string, f: EventFilters): EventListItem[] {
  const q = query.trim().toLowerCase()
  return list.filter(e =>
    (!q || [e.title, e.venue_text, e.community.name].some(t => t?.toLowerCase().includes(q))) &&
    (!f.audience.length || f.audience.includes(e.audience)) &&
    (!f.food.length || f.food.includes(e.food)) &&
    (!f.language.length || e.languages.some(l => f.language.includes(l))))
}

/**
 * Explore's "Events" view: the Places | Events switch turns it on, the next 14 days of approved events load, and each event with
 * a position gets a day-tagged pin on top of the map. The page hides the place pins and
 * the card strip while this view is on.
 */
export function useExploreEvents(
  getMap: () => google.maps.Map | null,
  getMarkerLib: () => typeof google.maps.marker | null,
  locale: () => string,
) {
  const router = useRouter()
  const eventsMode = ref(false)
  const events = ref<EventListItem[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const range = ref<EventRange>('all')
  const query = ref('')
  const filters = ref<EventFilters>(noEventFilters())
  const shown = computed(() => filterEvents(eventsInRange(events.value, range.value), query.value, filters.value))
  /** Back to every event: date, search and filters. */
  function reset() {
    range.value = 'all'
    query.value = ''
    filters.value = noEventFilters()
  }
  let markers: google.maps.marker.AdvancedMarkerElement[] = []

  function clearMarkers() {
    for (const m of markers) m.map = null
    markers = []
  }

  function pinElement(e: EventListItem): HTMLElement {
    const el = document.createElement('button')
    el.type = 'button'
    el.setAttribute('data-testid', `event-pin-${e.id}`)
    el.textContent = eventDayTag(e.starts_at, locale())
    el.setAttribute('aria-label', e.title)
    el.style.cssText =
      'border:2px solid #fff;border-radius:999px;padding:4px 10px;background:#E67E22;color:#000;font:800 12px Inter,system-ui,sans-serif;' +
      'box-shadow:0 2px 8px rgba(0,0,0,.35);cursor:pointer;white-space:nowrap;'
    if (isHappeningNow(e)) el.style.animation = 'event-now-pulse 1.6s ease-out infinite'
    return el
  }

  function drawMarkers() {
    clearMarkers()
    const map = getMap()
    const lib = getMarkerLib()
    if (!eventsMode.value || !map || !lib) return
    injectPulseStyle()
    // One pin per spot: a weekly series would stack its dates there, with a later one on top.
    const taken = new Set<string>()
    for (const e of shown.value) {
      if (e.lat == null || e.lng == null || taken.has(`${e.lat},${e.lng}`)) continue
      taken.add(`${e.lat},${e.lng}`)
      const m = new lib.AdvancedMarkerElement({
        position: { lat: e.lat, lng: e.lng }, map, content: pinElement(e), title: e.title, zIndex: 900,
      })
      m.addListener('click', () => router.push(`/event/${e.id}`))
      markers.push(m)
    }
  }

  /** Bring the pins into the part of the map left between the header and the list. */
  function frame() {
    const map = getMap()
    const at = shown.value.flatMap(e => e.lat == null || e.lng == null ? [] : [{ lat: e.lat, lng: e.lng }])
    if (!eventsMode.value || !map || !at.length) return
    const height = map.getDiv().clientHeight
    const top = 240                      // ad, switch and date filters
    const bottom = height * 0.4 + 76     // the list and the tab bar
    if (at.every(p => p.lat === at[0].lat && p.lng === at[0].lng)) {
      map.setZoom(15)
      map.panTo(at[0])
      map.panBy(0, (bottom - top) / 2)
      return
    }
    const bounds = new google.maps.LatLngBounds()
    at.forEach(p => bounds.extend(p))
    map.fitBounds(bounds, { top, bottom, left: 40, right: 40 })
  }

  async function load() {
    loading.value = true
    failed.value = false
    try {
      events.value = await EventsService.listEvents({ to: new Date(Date.now() + 14 * 86400000).toISOString() })
    } catch (err) {
      console.warn('[events] explore', err)
      failed.value = true
      events.value = []
    } finally {
      loading.value = false
      drawMarkers()
      frame()
    }
  }


  watch(eventsMode, (on) => {
    if (on) load()
    else clearMarkers()
  })

  watch([range, query, filters], () => {
    drawMarkers()
    frame()
  })

  onBeforeUnmount(clearMarkers)

  return { eventsMode, range, query, filters, reset, events: shown, loading, failed, redraw: drawMarkers }
}

let pulseInjected = false
function injectPulseStyle() {
  if (pulseInjected || typeof document === 'undefined') return
  pulseInjected = true
  const s = document.createElement('style')
  s.textContent = '@keyframes event-now-pulse{0%{box-shadow:0 0 0 0 rgba(230,126,34,.7)}100%{box-shadow:0 0 0 14px rgba(230,126,34,0)}}' +
    '@media (prefers-reduced-motion:reduce){[data-testid^="event-pin-"]{animation:none!important}}'
  document.head.appendChild(s)
}
