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

export type EventTiming = 'live' | 'today' | 'later'

/** Running now, later today, or neither: drives the pin style and the badge on event cards. */
export function eventTiming(e: { starts_at: string; ends_at: string }, now = Date.now()): EventTiming {
  if (isHappeningNow(e, now)) return 'live'
  const start = new Date(e.starts_at)
  return start.getTime() > now && start.toDateString() === new Date(now).toDateString() ? 'today' : 'later'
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

/**
 * A weekly event once, with its next date (the list is in date order). The later dates are on the place page.
 * A date moved to another day or time, or renamed, is worth its own card and keeps it.
 */
export function nextOfEachSeries(list: EventListItem[]): EventListItem[] {
  const seen = new Set<string>()
  return list.filter(e => {
    if (!e.is_weekly) return true
    const d = new Date(e.starts_at)
    const key = [e.community.id, e.title, d.getDay(), d.getHours(), d.getMinutes()].join('|')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Map space covered at the top and bottom. On a short screen both shrink, so there is always room to frame the pins. */
export function framePadding(height: number): { top: number; bottom: number } {
  const top = 280                      // ad, switch and date filters, plus a pin (it stands above its point)
  const bottom = height * 0.32 + 100   // the list and the tab bar, plus room for the pin's glow
  const fit = Math.min(1, (height * 0.8) / (top + bottom))
  return { top: Math.round(top * fit), bottom: Math.round(bottom * fit) }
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
 * Explore's "Events" view: the Places | Events switch turns it on, the next 60 days of approved events load, and each event with
 * a position gets a day-tagged pin on top of the map. The page hides the place pins and
 * the card strip while this view is on.
 */
export function useExploreEvents(
  getMap: () => google.maps.Map | null,
  getMarkerLib: () => typeof google.maps.marker | null,
  locale: () => string,
  labels: () => { live: string; today: string },
) {
  const router = useRouter()
  const eventsMode = ref(false)
  const events = ref<EventListItem[]>([])
  const loading = ref(false)
  const failed = ref(false)
  const range = ref<EventRange>('all')
  const query = ref('')
  const filters = ref<EventFilters>(noEventFilters())
  const shown = computed(() => nextOfEachSeries(filterEvents(eventsInRange(events.value, range.value), query.value, filters.value)))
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
    const timing = eventTiming(e)
    el.dataset.timing = timing
    el.setAttribute('aria-label', e.title)
    const base = 'display:flex;align-items:center;gap:6px;border-radius:999px;cursor:pointer;white-space:nowrap;font-family:Inter,system-ui,sans-serif;'
    if (timing === 'live') {
      el.style.cssText = base + 'padding:8px 15px;border:3px solid #E67E22;background:#000;color:#fff;font-size:15px;font-weight:800;letter-spacing:.08em;' +
        'animation:event-now-pulse 1.4s ease-out infinite;'
      const dot = document.createElement('span')
      dot.className = 'event-live-dot'
      dot.style.cssText = 'width:10px;height:10px;border-radius:50%;background:#E67E22;animation:event-live-blink 1.4s ease-in-out infinite;'
      el.append(dot, labels().live)
    } else if (timing === 'today') {
      const time = new Date(e.starts_at).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })
      el.style.cssText = base + 'padding:7px 14px;border:3px solid #fff;background:#E67E22;color:#000;font-size:14px;font-weight:800;' +
        'box-shadow:0 0 0 6px rgba(230,126,34,.3),0 3px 10px rgba(0,0,0,.4);'
      el.textContent = `${labels().today} · ${time}`
    } else {
      // later days stay quiet, so today's and the running ones are what the eye finds
      el.style.cssText = base + 'padding:4px 10px;border:2px solid #E67E22;background:#fff;color:#000;font-size:12px;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,.25);'
      el.textContent = eventDayTag(e.starts_at, locale())
    }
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
        position: { lat: e.lat, lng: e.lng }, map, content: pinElement(e), title: e.title,
        zIndex: { live: 920, today: 910, later: 900 }[eventTiming(e)],
      })
      m.addListener('click', () => router.push(`/event/${e.id}`))
      markers.push(m)
    }
  }

  let sizeWatch: ResizeObserver | null = null

  /** Bring the pins into the part of the map left between the header and the list. */
  function frame() {
    const map = getMap()
    const at = shown.value.flatMap(e => e.lat == null || e.lng == null ? [] : [{ lat: e.lat, lng: e.lng }])
    sizeWatch?.disconnect()
    if (!eventsMode.value || !map || !at.length) return
    const div = map.getDiv()
    const height = div.clientHeight
    // Explore is still hidden behind another page: fitting into nothing zooms out to half of Asia.
    if (!height) {
      sizeWatch = new ResizeObserver(() => { if (div.clientHeight) requestAnimationFrame(frame) })
      sizeWatch.observe(div)
      return
    }
    const { top, bottom } = framePadding(height)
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
      events.value = await EventsService.listEvents({ to: new Date(Date.now() + 60 * 86400000).toISOString() })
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

  onBeforeUnmount(() => {
    sizeWatch?.disconnect()
    clearMarkers()
  })

  return { eventsMode, range, query, filters, reset, events: shown, loading, failed, redraw: () => { drawMarkers(); frame() } }
}

let pulseInjected = false
function injectPulseStyle() {
  if (pulseInjected || typeof document === 'undefined') return
  pulseInjected = true
  const s = document.createElement('style')
  s.textContent = '@keyframes event-now-pulse{0%{box-shadow:0 0 0 0 rgba(230,126,34,.7)}100%{box-shadow:0 0 0 14px rgba(230,126,34,0)}}' +
    '@keyframes event-live-blink{50%{opacity:.3}}' +
    '@media (prefers-reduced-motion:reduce){[data-testid^="event-pin-"],.event-live-dot{animation:none!important}}'
  document.head.appendChild(s)
}
