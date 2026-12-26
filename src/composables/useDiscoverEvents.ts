import { ref } from 'vue'
import { EventsService } from '@/services/EventsService'
import { nextOfEachSeries } from '@/composables/useExploreEvents'
import type { EventListItem } from '@/types/Events'

/** Events of the next two weeks for the Discover feed, the soonest first; a weekly one only once. */
export function useDiscoverEvents() {
  const events = ref<EventListItem[]>([])

  async function load() {
    try {
      const list = [...await EventsService.listEvents()].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
      events.value = nextOfEachSeries(list).filter((e) => Date.parse(e.ends_at) > Date.now())
    } catch {
      /* a bonus card: the feed works without it */
    }
  }

  return { events, load }
}
