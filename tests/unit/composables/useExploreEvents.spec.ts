import { describe, it, expect } from 'vitest'
import { eventDayTag, isHappeningNow } from '@/composables/useExploreEvents'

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
