// Outline icons for facilities, trophy categories and membership levels (Lucide, 1.5px stroke).
// The emoji fields in muslimFacilities.ts stay: Discord messages to staff still use them.
import { h, type Component, type FunctionalComponent } from 'vue'
import {
  BadgeCheck, Banknote, Building2, Camera, Compass, Droplet, Flame, Ham, Hand, HeartHandshake,
  Leaf, Map as MapIcon, MoonStar, PenLine, Search, ShowerHead, Star, Trophy, UserRound,
  UsersRound, Utensils, Wifi, WineOff, Wrench,
} from 'lucide-vue-next'

// Lucide has no mosque
const Mosque: FunctionalComponent<{ size?: number | string; strokeWidth?: number | string }> = (p) =>
  h('svg', {
    width: p.size ?? 24, height: p.size ?? 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    'stroke-width': p.strokeWidth ?? 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }, [
    h('path', { d: 'M7 13c0-3 2-4.5 5-6.5 3 2 5 3.5 5 6.5z' }),
    h('path', { d: 'M6 13h12v8H6zM10 21v-3a2 2 0 0 1 4 0v3M12 6.5V3M3 21V9l1-2 1 2v12M19 21V9l1-2 1 2v12M2 21h20' }),
  ])

// Lucide has no pig: a crossed-out ham, always shown next to its label
const PorkFree: FunctionalComponent = (_, { attrs }) =>
  h(Ham, attrs, { default: () => [h('path', { d: 'M3 3l18 18' })] })

export const FACILITY_GLYPHS: Record<string, Component> = {
  halal_certified: BadgeCheck,
  halal_food: Utensils,
  prayer_room: Mosque,
  wudu: Droplet,
  pork_free: PorkFree,
  muslim_owned: UserRound,
  alcohol_free: WineOff,
  muslim_staff: UsersRound,
  space_to_pray: MoonStar,
  vegan_option: Leaf,
  bidet: ShowerHead,
  cash_only: Banknote,
  qibla_direction: Compass,
  free_wifi: Wifi,
}

export const TROPHY_GLYPHS: Record<string, Component> = {
  scanner: Camera,
  halal_hunter: Search,
  explorer: MapIcon,
  community_pillar: Building2,
  community_voice: PenLine,
  halal_habit: Flame,
}
export const TROPHY_FALLBACK: Component = Trophy

export const MEMBER_GLYPHS: Record<string, Component> = {
  Free: Hand,
  'Founding Supporter': HeartHandshake,
  Supporter: HeartHandshake,
  Developer: Wrench,
  Contributor: Star,
}

// The same mosque for <ion-icon> (map pins and the Explore category chips)
export const mosqueOutline =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' class='ionicon'><path fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' d='M7 13c0-3 2-4.5 5-6.5 3 2 5 3.5 5 6.5zM6 13h12v8H6zM10 21v-3a2 2 0 0 1 4 0v3M12 6.5V3M3 21V9l1-2 1 2v12M19 21V9l1-2 1 2v12M2 21h20'/></svg>"
