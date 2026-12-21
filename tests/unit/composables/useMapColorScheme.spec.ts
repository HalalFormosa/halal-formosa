import { describe, it, expect, beforeEach } from 'vitest'
import { isNightAt, wantsDarkMap, setMapColorMode, mapColorMode } from '@/composables/useMapColorScheme'

const TAIPEI = { lat: 25.0418, lng: 121.5437 }
// Taipei is UTC+8; sunset there in early December is about 17:05.
const noon = new Date('2026-12-04T04:00:00Z') // 12:00 Taipei
const beforeSunset = new Date('2026-12-04T08:45:00Z') // 16:45 Taipei
const evening = new Date('2026-12-04T09:30:00Z') // 17:30 Taipei
const night = new Date('2026-12-04T16:00:00Z') // 00:00 Taipei
const dawn = new Date('2026-12-04T23:00:00Z') // 07:00 Taipei, after sunrise (~06:30)

describe('map color scheme', () => {
  beforeEach(() => {
    localStorage.clear()
    setMapColorMode('app')
  })

  it('knows day from night by the sun at that place', () => {
    expect(isNightAt(TAIPEI.lat, TAIPEI.lng, noon)).toBe(false)
    expect(isNightAt(TAIPEI.lat, TAIPEI.lng, beforeSunset)).toBe(false)
    expect(isNightAt(TAIPEI.lat, TAIPEI.lng, evening)).toBe(true)
    expect(isNightAt(TAIPEI.lat, TAIPEI.lng, night)).toBe(true)
    expect(isNightAt(TAIPEI.lat, TAIPEI.lng, dawn)).toBe(false)
  })

  it('auto follows the sun, whatever the app theme', () => {
    expect(wantsDarkMap(TAIPEI, true, 'auto', noon)).toBe(false)
    expect(wantsDarkMap(TAIPEI, false, 'auto', night)).toBe(true)
  })

  it('other modes ignore the time', () => {
    expect(wantsDarkMap(TAIPEI, true, 'app', noon)).toBe(true)
    expect(wantsDarkMap(TAIPEI, false, 'app', night)).toBe(false)
    expect(wantsDarkMap(TAIPEI, false, 'dark', noon)).toBe(true)
    expect(wantsDarkMap(TAIPEI, true, 'light', night)).toBe(false)
  })

  it('saves the choice and treats "same as app" as the default', () => {
    setMapColorMode('auto')
    expect(mapColorMode.value).toBe('auto')
    expect(localStorage.getItem('map_color_mode')).toBe('auto')
    setMapColorMode('app')
    expect(localStorage.getItem('map_color_mode')).toBeNull()
  })

  it('follows the app theme by default', () => {
    expect(mapColorMode.value).toBe('app')
    expect(wantsDarkMap(TAIPEI, true, undefined, noon)).toBe(true)
    expect(wantsDarkMap(TAIPEI, false, undefined, night)).toBe(false)
  })
})
