/** A Google Calendar "add event" link (works on web and in the in-app browser; no calendar permission needed). */
export interface CalendarEvent {
  title: string
  description?: string | null
  starts_at: string
  ends_at: string
  venue_text?: string | null
}

/** 2026-12-07T09:30:00.000Z -> 20261207T093000Z */
function stamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function googleCalendarUrl(e: CalendarEvent): string {
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${stamp(e.starts_at)}/${stamp(e.ends_at)}`,
  })
  if (e.description) p.set('details', e.description.slice(0, 800))
  if (e.venue_text) p.set('location', e.venue_text)
  return `https://calendar.google.com/calendar/render?${p.toString()}`
}
