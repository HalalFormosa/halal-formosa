import { describe, it, expect } from 'vitest'
import { eventDayTag, isHappeningNow, eventsInRange, filterEvents, noEventFilters } from '@/composables/useExploreEvents'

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

describe('filterEvents', () => {
  const list = [
    { title: 'Weekly Bazaar', venue_text: 'Taipei Grand Mosque', community: { name: 'IMA' }, audience: 'mixed', food: 'muslim_owned', languages: ['id'] },
    { title: 'Sisters circle', venue_text: 'NTUST', community: { name: 'MSA' }, audience: 'sisters', food: 'byo', languages: ['en', 'ar'] },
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
    expect(titles('', { language: ['ar'] })).toEqual(['Sisters circle'])
    expect(titles('bazaar', { language: ['ar'] })).toEqual([])
  })
})
