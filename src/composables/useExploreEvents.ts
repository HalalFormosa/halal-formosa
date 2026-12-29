import { eventPath } from '@/utils/eventLink'
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { popIn } from '@/utils/popIn'
import { useRouter } from 'vue-router'
import { EventsService } from '@/services/EventsService'
import { EVENT_CATEGORY_ICONS } from '@/utils/eventCategories'
import { EVENT_CATEGORIES, type EventCategory, type EventListItem } from '@/types/Events'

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

export interface EventFilters { category: string[]; audience: string[]; food: string[]; language: string[] }
export const noEventFilters = (): EventFilters => ({ category: [], audience: [], food: [], language: [] })

/** Search by title, venue or host; within a filter group any choice matches, and every group must match. */
export function filterEvents(list: EventListItem[], query: string, f: EventFilters): EventListItem[] {
  const q = query.trim().toLowerCase()
  return list.filter(e =>
    (!q || [e.title, e.venue_text, e.community.name].some(t => t?.toLowerCase().includes(q))) &&
    (!f.category.length || f.category.includes(e.category)) &&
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
  labels: () => { live: string; today: string; weekly: string; category: (c: EventCategory) => string },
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
  /** The kinds of event coming up, for the filter. */
  const categories = computed(() => EVENT_CATEGORIES.filter(c => events.value.some(e => e.category === c)))
  /** Back to every event: date, search and filters. */
  function reset() {
    range.value = 'all'
    query.value = ''
    filters.value = noEventFilters()
  }
  let markers: google.maps.marker.AdvancedMarkerElement[] = []
  const pinAt = new Map<string, google.maps.marker.AdvancedMarkerElement>() // by spot: events at one place share a pin

  function clearMarkers() {
    closePopup()
    for (const m of markers) m.map = null
    markers = []
    pinAt.clear()
  }

  // The first tap on a pin opens a small card above it, like the place pins; a second tap, or a tap on the card, opens the event.
  let popup: google.maps.InfoWindow | null = null
  let popupId: string | null = null
  let slideTimer: ReturnType<typeof setTimeout> | undefined

  function closePopup() {
    clearTimeout(slideTimer)
    popupId = null
    popup?.close()
  }

  function tapPin(e: EventListItem, m: google.maps.marker.AdvancedMarkerElement) {
    if (popupId === e.id) {
      router.push(eventPath(e))
      return
    }
    const map = getMap()
    if (!map) return
    clearTimeout(slideTimer)
    if (!popup) {
      popup = new google.maps.InfoWindow({ disableAutoPan: true }) // it knows nothing of the header and the list: see slideIntoView
      popup.addListener('closeclick', () => { popupId = null })
    }
    const card = popupElement(e)
    popup.setContent(card)
    popup.open(map, m)
    popupId = e.id
    // Not at once: a quick second tap must still find the pin where it was
    slideTimer = setTimeout(() => { if (popupId === e.id) slideIntoView(card, m) }, 400)
  }

  /**
   * A tap on an event card over the map: move to its pin and show its popup. The card opens the event only
   * through its Details button. Events with no pin leave the map as it is.
   */
  function focus(e: EventListItem): void {
    const map = getMap()
    const m = pinAt.get(`${e.lat},${e.lng}`)
    if (!map || !m || e.lat == null || e.lng == null) return
    if ((map.getZoom() ?? 0) < 15) map.setZoom(15)
    const { top, bottom } = framePadding(map.getDiv().clientHeight)
    map.panTo({ lat: e.lat, lng: e.lng })
    map.panBy(0, (bottom - top) / 2) // the middle of what the header and the cards leave free
    if (popupId !== e.id) tapPin(e, m) // tapPin on the open one would open the page
  }

  /** Slide the map when the card is cut off by the filters above, the list below or a side. */
  function slideIntoView(card: HTMLElement, m: google.maps.marker.AdvancedMarkerElement) {
    const map = getMap()
    const box = (card.closest('.gm-style-iw-c') ?? card).getBoundingClientRect()
    const pin = (m.content as HTMLElement | null)?.getBoundingClientRect()
    if (!map || !pin || !box.height) return
    const area = map.getDiv().getBoundingClientRect()
    const top = (document.querySelector('.event-ranges')?.getBoundingClientRect().bottom ?? area.top) + 8
    const bottom = (document.querySelector('.events-sheet')?.getBoundingClientRect().top ?? area.bottom) - 12
    const by = (from: number, to: number, min: number, max: number) => from < min ? from - min : to > max ? Math.min(to - max, from - min) : 0
    const dx = by(box.left, box.right, area.left + 8, area.right - 8)
    const dy = by(box.top, pin.bottom, top, bottom)
    if (dx || dy) map.panBy(dx, dy)
  }

  /** Built from text nodes: titles and venues are written by organizers, never put them in as HTML. */
  function popupElement(e: EventListItem): HTMLElement {
    const card = document.createElement('button')
    card.type = 'button'
    card.setAttribute('data-testid', 'event-popup')
    card.style.cssText = 'display:block;width:210px;padding:2px;border:0;background:none;color:#222;text-align:start;font-family:Inter,system-ui,sans-serif;cursor:pointer;'
    const line = (text: string, css: string) => {
      const el = document.createElement('span')
      el.textContent = text
      el.style.cssText = 'display:block;line-height:1.35;' + css
      card.append(el)
    }
    if (e.cover_path) {
      const img = document.createElement('img')
      img.src = EventsService.coverUrl(e.cover_path)
      img.alt = ''
      img.style.cssText = 'display:block;width:100%;height:52px;object-fit:cover;border-radius:6px;margin-bottom:5px;'
      img.onerror = () => img.remove()
      card.append(img)
    }
    const start = new Date(e.starts_at)
    const when = `${start.toLocaleDateString(locale(), { weekday: 'short', month: 'short', day: 'numeric' })} · ${start.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })}`
    if (e.category !== 'other') line(labels().category(e.category), 'width:fit-content;margin-bottom:3px;padding:1px 8px;border-radius:999px;background:#FDF1E6;font-size:11px;font-weight:600;')
    line(e.title, 'font-size:14px;font-weight:700;overflow-wrap:anywhere;')
    line(e.is_weekly ? `${when} · ${labels().weekly}` : when, 'margin-top:2px;font-size:11.5px;font-weight:600;')
    if (e.venue_text) line(e.venue_text.split(',')[0], 'font-size:12px;color:#6b7280;overflow-wrap:anywhere;')
    card.addEventListener('click', () => router.push(eventPath(e)))
    return card
  }

  function pinElement(e: EventListItem): HTMLElement {
    const el = document.createElement('button')
    el.type = 'button'
    el.setAttribute('data-testid', `event-pin-${e.id}`)
    const timing = eventTiming(e)
    el.dataset.timing = timing
    el.setAttribute('aria-label', e.title)
    // Google reports a fast double tap as one click, so the second tap is caught here
    let last = { time: 0, x: 0, y: 0 }
    el.addEventListener('pointerup', (ev) => {
      const near = Math.hypot(ev.clientX - last.x, ev.clientY - last.y) < 20
      if (near && ev.timeStamp - last.time < 400) router.push(eventPath(e))
      last = { time: ev.timeStamp, x: ev.clientX, y: ev.clientY }
    })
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
    const icon = EVENT_CATEGORY_ICONS[e.category]
    if (icon && timing !== 'live') { // a live pin already has its blinking dot
      const i = document.createElement('ion-icon')
      i.icon = icon
      i.setAttribute('aria-hidden', 'true')
      i.style.cssText = 'flex:none;font-size:1.15em;'
      el.prepend(i)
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
      const pin = pinElement(e)
      popIn(pin)
      const m = new lib.AdvancedMarkerElement({
        position: { lat: e.lat, lng: e.lng }, map, content: pin, title: e.title,
        zIndex: { live: 920, today: 910, later: 900 }[eventTiming(e)],
      })
      m.addListener('click', () => tapPin(e, m))
      markers.push(m)
      pinAt.set(`${e.lat},${e.lng}`, m)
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

  const signature = (list: EventListItem[]) => list.map(e => `${e.id}@${e.starts_at}`).join()

  /**
   * Fetch the next 60 days. When a list from an earlier visit is already there it stays on screen (and its pins are
   * already drawn) while this runs, and the pins are only redrawn if the list changed: so the second switch to
   * Events is instant instead of waiting for the network.
   */
  async function load() {
    const before = signature(events.value)
    const hadList = events.value.length > 0
    loading.value = !hadList
    failed.value = false
    let changed = true
    try {
      events.value = await EventsService.listEvents({ to: new Date(Date.now() + 60 * 86400000).toISOString() })
      changed = !hadList || signature(events.value) !== before
    } catch (err) {
      console.warn('[events] explore', err)
      failed.value = !hadList // a refresh that fails keeps the list the person already sees
      if (!hadList) events.value = []
      changed = !hadList
    } finally {
      loading.value = false
      if (changed) {
        drawMarkers()
        frame()
      }
    }
  }


  watch(eventsMode, (on) => {
    if (on) {
      if (events.value.length) { drawMarkers(); frame() } // the last list, straight away; load() refreshes it quietly
      load()
    } else clearMarkers()
  })

  watch([range, query, filters], () => {
    drawMarkers()
    frame()
  })

  onBeforeUnmount(() => {
    sizeWatch?.disconnect()
    clearMarkers()
  })

  return { eventsMode, range, query, filters, categories, reset, events: shown, loading, failed, redraw: () => { drawMarkers(); frame() }, focus }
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
