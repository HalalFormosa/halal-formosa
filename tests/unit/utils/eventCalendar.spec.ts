import { describe, it, expect } from 'vitest'
import { googleCalendarUrl } from '@/utils/eventCalendar'

describe('googleCalendarUrl', () => {
  it('formats the dates in UTC without separators', () => {
    const url = new URL(googleCalendarUrl({ title: 'Iftar', starts_at: '2027-02-18T10:30:00.000Z', ends_at: '2027-02-18T12:00:00.000Z' }))
    expect(url.searchParams.get('dates')).toBe('20270218T103000Z/20270218T120000Z')
    expect(url.searchParams.get('text')).toBe('Iftar')
    expect(url.searchParams.get('location')).toBeNull()
  })

  it('adds the venue and caps a long description', () => {
    const url = new URL(googleCalendarUrl({
      title: 'Study circle', description: 'x'.repeat(2000), venue_text: 'Taipei Grand Mosque',
      starts_at: '2027-03-01T10:00:00Z', ends_at: '2027-03-01T11:00:00Z',
    }))
    expect(url.searchParams.get('location')).toBe('Taipei Grand Mosque')
    expect(url.searchParams.get('details')).toHaveLength(800)
  })
})
