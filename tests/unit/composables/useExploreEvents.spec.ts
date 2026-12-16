import { describe, it, expect } from 'vitest'
import { eventDayTag, eventTiming, isHappeningNow, eventsInRange, filterEvents, framePadding, nextOfEachSeries, noEventFilters } from '@/composables/useExploreEvents'

describe('eventDayTag', () => {
  it('shows weekday and day number', () => {
    const tag = eventDayTag(new Date(2027, 1, 18, 19, 0).toISOString(), 'en')
    expect(tag).toBe('Thu 18')
  })
})

describe('isHappeningNow', () => {
  const e = { starts_at: '2027-02-18T10:00:00Z', ends_at: '2027-02-18T12:00:00Z' }
  it('is true during the event', () => expect(isHappeningNow(e, Date.parse('2027-02-18T11:00:00Z'))).toBe(true))
  it('is false before and after', () => {
    expect(isHappeningNow(e, Date.parse('2027-02-18T09:59:00Z'))).toBe(false)
    expect(isHappeningNow(e, Date.parse('2027-02-18T12:01:00Z'))).toBe(false)
  })
})

describe('eventsInRange', () => {
  const now = new Date(2027, 1, 18, 12, 0)
  const at = (day: number) => ({ starts_at: new Date(2027, 1, day, 19, 0).toISOString() })
  const list = [at(18), at(24), at(25)]
  it('keeps today only', () => expect(eventsInRange(list, 'today', now)).toEqual([at(18)]))
  it('keeps the next seven days', () => expect(eventsInRange(list, 'week', now)).toEqual([at(18), at(24)]))
  it('keeps everything for all', () => expect(eventsInRange(list, 'all', now)).toHaveLength(3))
})

describe('eventTiming', () => {
  const e = { starts_at: new Date(2027, 1, 18, 19, 0).toISOString(), ends_at: new Date(2027, 1, 18, 21, 0).toISOString() }
  const at = (d: number, h: number) => new Date(2027, 1, d, h).getTime()
  it('is today before the start, live during, and later on other days', () => {
    expect(eventTiming(e, at(18, 9))).toBe('today')
    expect(eventTiming(e, at(18, 20))).toBe('live')
    expect(eventTiming(e, at(17, 20))).toBe('later')
  })
})

describe('nextOfEachSeries', () => {
  const ev = (id: string, day: number, over = {}) => ({ id, title: 'Bazaar', is_weekly: true, community: { id: 'c1' }, starts_at: new Date(2027, 1, day, 10, 0).toISOString(), ...over })
  const ids = (l: unknown[]) => nextOfEachSeries(l as any[]).map(e => e.id)
  it('keeps only the next date of a weekly event', () => expect(ids([ev('a', 6), ev('b', 13), ev('c', 20)])).toEqual(['a']))
  it('keeps one-off events, other hosts and other weekdays', () => {
    expect(ids([ev('a', 6), ev('b', 7), ev('c', 13, { is_weekly: false }), ev('d', 13, { community: { id: 'c2' } }), ev('e', 13)])).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('filterEvents', () => {
  const list = [
    { title: 'Weekly Bazaar', venue_text: 'Taipei Grand Mosque', community: { name: 'IMA' }, category: 'bazaar', audience: 'mixed', food: 'muslim_owned', languages: ['id'] },
    { title: 'Sisters circle', venue_text: 'NTUST', community: { name: 'MSA' }, category: 'study', audience: 'sisters', food: 'byo', languages: ['en', 'ar'] },
  ] as any[]
  const titles = (q: string, f: Partial<ReturnType<typeof noEventFilters>> = {}) => filterEvents(list, q, { ...noEventFilters(), ...f }).map((e) => e.title)

  it('searches the title, venue and host', () => {
    expect(titles(' bazaar ')).toEqual(['Weekly Bazaar'])
    expect(titles('ntust')).toEqual(['Sisters circle'])
    expect(titles('ima')).toEqual(['Weekly Bazaar'])
  })

  it('takes any choice inside a group, and every group together', () => {
    expect(titles('', { audience: ['sisters', 'mixed'] })).toHaveLength(2)
    expect(titles('', { audience: ['sisters', 'mixed'], food: ['byo'] })).toEqual(['Sisters circle'])
    expect(titles('', { category: ['bazaar', 'food'] })).toEqual(['Weekly Bazaar'])
    expect(titles('', { language: ['ar'] })).toEqual(['Sisters circle'])
    expect(titles('bazaar', { language: ['ar'] })).toEqual([])
  })
})

describe('framePadding', () => {
  it('always leaves a fifth of the map for the pins, also on a short phone', () => {
    for (const h of [480, 595, 740, 1300]) {
      const { top, bottom } = framePadding(h)
      expect(h - top - bottom).toBeGreaterThanOrEqual(h * 0.2 - 1)
    }
  })
})
