import { describe, it, expect } from 'vitest'
import {
  chunk, deliveryLogRows, formatTime, planNotifications, userFilters, USERS_PER_REQUEST, type NotificationRow,
} from '../../../supabase/functions/send-event-notifications/messages'

const row = (kind: NotificationRow['kind'], eventId: string, userId: string, extra: Partial<NotificationRow> = {}): NotificationRow => ({
  kind, event_id: eventId, user_id: userId, title: 'Community Iftar', starts_at: '2027-02-18T10:30:00Z',
  venue_text: 'Taipei Grand Mosque', community_name: 'NTU MSA', community_slug: 'ntu-msa', ...extra,
})

describe('formatTime', () => {
  it('uses Taipei time (UTC+8)', () => expect(formatTime('2027-02-18T10:30:00Z')).toBe('18:30'))
})

describe('planNotifications', () => {
  it('sends one reminder push per event to all its users', () => {
    const pushes = planNotifications([row('day', 'e1', 'u1'), row('day', 'e1', 'u2'), row('day', 'e2', 'u1')])
    expect(pushes).toHaveLength(2)
    expect(pushes.find((p) => p.link.endsWith('e1'))!.userIds).toEqual(['u1', 'u2'])
    expect(pushes[0].headings.en).toBe('Tomorrow: Community Iftar')
  })

  it('keeps day, 2h and cancel apart even for the same event', () => {
    const pushes = planNotifications([row('day', 'e1', 'u1'), row('2h', 'e1', 'u1'), row('cancel', 'e1', 'u1')])
    expect(pushes.map((p) => p.kind).sort()).toEqual(['2h', 'cancel', 'day'])
  })

  it('merges a user with several new events into one push and batches the single ones', () => {
    const pushes = planNotifications([
      row('new', 'e1', 'u1'), row('new', 'e2', 'u1'), row('new', 'e1', 'u2'), row('new', 'e1', 'u3'),
    ])
    const merged = pushes.find((p) => p.userIds.length === 1 && p.userIds[0] === 'u1')!
    expect(merged.headings.en).toBe('2 new events')
    expect(merged.link).toBe('myapp://events')
    const single = pushes.find((p) => p.link === 'myapp://event/e1')!
    expect(single.userIds).toEqual(['u2', 'u3'])
    expect(pushes).toHaveLength(2)
  })

  it('has every language and never leaves a text empty', () => {
    for (const p of planNotifications([row('day', 'e1', 'u1'), row('2h', 'e1', 'u1'), row('cancel', 'e1', 'u1'), row('new', 'e1', 'u1')])) {
      for (const lang of ['en', 'id', 'ms', 'zh', 'zh-Hant', 'zh-Hans'] as const) {
        expect(p.headings[lang].length).toBeGreaterThan(0)
        expect(p.contents[lang].length).toBeGreaterThan(0)
      }
    }
  })

  it('shortens a very long title and works without a venue', () => {
    const [p] = planNotifications([row('2h', 'e1', 'u1', { title: 'x'.repeat(300), venue_text: null })])
    expect(p.headings.en.length).toBeLessThan(120)
    expect(p.contents.en).toBe('Today at 18:30')
  })

  it('returns nothing for nothing', () => expect(planNotifications([])).toEqual([]))
})

describe('userFilters and chunk', () => {
  it('joins users with OR', () => {
    expect(userFilters(['a', 'b'])).toEqual([
      { field: 'tag', key: 'user_id', relation: '=', value: 'a' }, { operator: 'OR' },
      { field: 'tag', key: 'user_id', relation: '=', value: 'b' },
    ])
  })
  it('stays under OneSignal\'s 200 filters per request', () => {
    expect(userFilters(Array.from({ length: USERS_PER_REQUEST }, (_, i) => String(i))).length).toBeLessThanOrEqual(200)
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
  })
})

describe('deliveryLogRows', () => {
  const id = '3f2b8c1e-9d4a-4e7b-8a21-5c6d7e8f9a0b'
  it('writes one row per person with the event, kind and result', () => {
    const rows = deliveryLogRows({ kind: 'day', link: `myapp://event/${id}` }, ['u1', 'u2'], { status: 'sent', providerId: 'os-1' })
    expect(rows).toEqual([
      { source: 'event', kind: 'day', event_id: id, user_id: 'u1', status: 'sent', provider_id: 'os-1', error: null },
      { source: 'event', kind: 'day', event_id: id, user_id: 'u2', status: 'sent', provider_id: 'os-1', error: null },
    ])
  })
  it('has no event id for the several-events digest link, and keeps errors short', () => {
    const [r] = deliveryLogRows({ kind: 'new', link: 'myapp://events' }, ['u1'], { status: 'failed', error: 'x'.repeat(1000) })
    expect(r.event_id).toBeNull()
    expect(r.error).toHaveLength(300)
    expect(r.status).toBe('failed')
  })
})
