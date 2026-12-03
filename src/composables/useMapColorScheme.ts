import { ref } from 'vue'
import { sunPosition } from '@/utils/qibla/sun'

/**
 * "Map color" setting for the Explore map. Stored on this device only.
 *  - app:   follow the app's own light/dark theme (the default: the map then
 *           matches the cards and bars drawn over it, and an app that follows
 *           the phone's scheduled dark mode is already dark at night)
 *  - auto:  dark from sunset to sunrise where the user is (like Google Maps)
 *  - light / dark: always that
 *
 * Google only lets a map's color scheme be chosen when the map is created, and
 * creating another map is billed as an extra map load. So the choice is made
 * once, when Explore builds its map (once per app session); a change in the
 * setting, or sunset during a session, shows the next time the app opens.
 */
export type MapColorMode = 'auto' | 'app' | 'light' | 'dark'

const KEY = 'map_color_mode'
const MODES: MapColorMode[] = ['app', 'auto', 'light', 'dark']
const DEFAULT_MODE: MapColorMode = 'app'

/** The sun's centre is 0.833 degrees below the horizon at sunset (refraction + its radius). */
const SUNSET_ELEVATION = -0.833

function load(): MapColorMode {
  try {
    const v = localStorage.getItem(KEY) as MapColorMode | null
    return v && MODES.includes(v) ? v : DEFAULT_MODE
  } catch {
    return DEFAULT_MODE
  }
}

export const mapColorMode = ref<MapColorMode>(load())

export function setMapColorMode(mode: MapColorMode): void {
  mapColorMode.value = mode
  try {
    if (mode === DEFAULT_MODE) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, mode)
  } catch {
    /* storage unavailable: the choice just lasts for this session */
  }
}

/** True between sunset and sunrise at this place. */
export function isNightAt(lat: number, lng: number, date: Date = new Date()): boolean {
  return sunPosition(date, lat, lng).elevation < SUNSET_ELEVATION
}

/** Whether the map should be created dark, for the current setting. */
export function wantsDarkMap(
  where: { lat: number; lng: number },
  appIsDark: boolean,
  mode: MapColorMode = mapColorMode.value,
  date: Date = new Date(),
): boolean {
  switch (mode) {
    case 'dark': return true
    case 'light': return false
    case 'auto': return isNightAt(where.lat, where.lng, date)
    default: return appIsDark
  }
}
