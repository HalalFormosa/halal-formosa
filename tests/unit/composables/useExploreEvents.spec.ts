import { describe, it, expect } from 'vitest'
import { eventDayTag, isHappeningNow, eventsInRange } from '@/composables/useExploreEvents'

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
