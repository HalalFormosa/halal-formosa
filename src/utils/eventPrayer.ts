import { PrayTime } from 'praytime'
import { defaultPrayerSettings, type PrayerSettings } from '@/composables/usePrayerSettings'

export type EventPrayerName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'
export interface EventPrayer { name: EventPrayerName; time: string } // time = HH:MM at the venue

// Phase 1 pilot is Taiwan, which has no daylight saving: a fixed +08:00 offset is exact.
const TAIPEI_OFFSET_MIN = 8 * 60
const TAIPEI = { lat: 25.033, lng: 121.565 }
const NAMES: EventPrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']

/** Calendar parts of an instant as seen in Taipei. */
function taipeiParts(ms: number) {
  const d = new Date(ms + TAIPEI_OFFSET_MIN * 60000)
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate() }
}

/** The instant (ms) of HH:MM on a Taipei calendar day. */
function taipeiInstant(p: { y: number; m: number; day: number }, hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm)
  if (!m) return null
  return Date.UTC(p.y, p.m, p.day, Number(m[1]), Number(m[2])) - TAIPEI_OFFSET_MIN * 60000
}

/**
 * Which of the five daily prayers start while the event is running (start inclusive, end exclusive).
 * The organizer form uses this to ask for a prayer break. Uses the organizer's own calculation settings.
 */
export function prayersDuringEvent(
  startsAt: Date,
  endsAt: Date,
  coords?: { lat: number; lng: number } | null,
  settings: PrayerSettings = defaultPrayerSettings(),
): EventPrayer[] {
  const s = startsAt.getTime()
  const e = endsAt.getTime()
  if (!(e > s)) return []
  const c = coords ?? TAIPEI
  const found: EventPrayer[] = []

  // an event can cross midnight, so look at every Taipei day it touches
  const first = taipeiParts(s)
  const last = taipeiParts(e)
  let cursor = Date.UTC(first.y, first.m, first.day)
  const end = Date.UTC(last.y, last.m, last.day)
  for (let guard = 0; cursor <= end && guard < 3; guard++, cursor += 86400000) {
    const d = new Date(cursor)
    const parts = { y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate() }
    const pt = new PrayTime(settings.method)
    pt.location([c.lat, c.lng]).timezone('Asia/Taipei').format('24h')
      .adjust({ highLats: 'AngleBased', asr: settings.asr }).tune({ ...settings.tune })
    // PrayTime reads the local calendar date, so hand it a local date with the Taipei Y/M/D
    const times = pt.getTimes(new Date(parts.y, parts.m, parts.day)) as Record<string, string>
    for (const name of NAMES) {
      const at = taipeiInstant(parts, times[name])
      if (at !== null && at >= s && at < e) found.push({ name, time: times[name] })
    }
  }
  return found
}
