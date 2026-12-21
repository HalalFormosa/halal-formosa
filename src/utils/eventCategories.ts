import {
  bookOutline, heartOutline, micOutline, moonOutline, peopleOutline, restaurantOutline, schoolOutline, storefrontOutline,
} from 'ionicons/icons'
import type { EventCategory } from '@/types/Events'

/** One icon per category. 'other' has none: it says nothing, so pins and cards leave it out. */
export const EVENT_CATEGORY_ICONS: Partial<Record<EventCategory, string>> = {
  prayer: moonOutline,
  study: bookOutline,
  talk: micOutline,
  bazaar: storefrontOutline,
  food: restaurantOutline,
  social: peopleOutline,
  workshop: schoolOutline,
  charity: heartOutline,
}
