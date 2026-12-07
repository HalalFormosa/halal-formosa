import { describe, it, expect } from 'vitest'
import { prayersDuringEvent } from '@/utils/eventPrayer'

// Taipei is UTC+8 all year. 2026-12-12 18:30 Taipei = 10:30 UTC.
const taipei = (iso: string) => new Date(iso + '+08:00')

describe('prayersDuringEvent', () => {
  it('finds Maghrib inside an evening iftar-style event', () => {
    const p = prayersDuringEvent(taipei('2026-12-12T17:00:00'), taipei('2026-12-12T19:00:00'))
    expect(p.map((x) => x.name)).toContain('maghrib')
    expect(p.find((x) => x.name === 'maghrib')!.time).toMatch(/^17:\d\d$/)
  })

  it('finds nothing in a short late-afternoon slot between Asr and Maghrib', () => {
    expect(prayersDuringEvent(taipei('2026-12-12T15:30:00'), taipei('2026-12-12T16:30:00'))).toEqual([])
  })

  it('finds Dhuhr in a lunchtime event', () => {
    const p = prayersDuringEvent(taipei('2026-12-12T11:30:00'), taipei('2026-12-12T13:30:00'))
    expect(p.map((x) => x.name)).toEqual(['dhuhr'])
  })

  it('handles an event that crosses midnight (Isha and the next day Fajr)', () => {
    const p = prayersDuringEvent(taipei('2026-12-12T18:00:00'), taipei('2026-12-13T07:00:00'))
    const names = p.map((x) => x.name)
    expect(names).toContain('isha')
    expect(names).toContain('fajr')
  })

  it('treats the end as exclusive and rejects an empty or backwards range', () => {
    const t = taipei('2026-12-12T17:00:00')
    expect(prayersDuringEvent(t, t)).toEqual([])
    expect(prayersDuringEvent(taipei('2026-12-12T19:00:00'), t)).toEqual([])
  })
})
