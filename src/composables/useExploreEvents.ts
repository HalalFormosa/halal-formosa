import { ref, watch, onBeforeUnmount } from 'vue'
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

/**
 * Explore's "Events" mode: the chip turns it on, the next 14 days of approved events load, and each event with
 * a position gets a day-tagged pin on top of the map. It sits beside the place pins and never touches the
 * clusterer or the card strip, so switching it on or off cannot disturb them.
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
    for (const e of events.value) {
      if (e.lat == null || e.lng == null) continue
      const m = new lib.AdvancedMarkerElement({
        position: { lat: e.lat, lng: e.lng }, map, content: pinElement(e), title: e.title, zIndex: 900,
      })
      m.addListener('click', () => router.push(`/event/${e.id}`))
      markers.push(m)
    }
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
    }
  }

  function toggle() {
    eventsMode.value = !eventsMode.value
  }

  watch(eventsMode, (on) => {
    if (on) load()
    else clearMarkers()
  })

  onBeforeUnmount(clearMarkers)

  return { eventsMode, events, loading, failed, toggle, redraw: drawMarkers }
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
