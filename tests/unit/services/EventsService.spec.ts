import { describe, it, expect } from 'vitest'
import en from '@/locales/en.json'
import { EVENT_ERROR_CODES, eventErrorCode } from '@/services/EventsService'
import { COMMUNITY_TYPES, EVENT_AUDIENCES, EVENT_FOODS, EVENT_LANGUAGES } from '@/types/Events'

const events = (en as any).events

describe('EventsService error codes', () => {
  it('recognises only the codes the database raises', () => {
    expect(eventErrorCode({ message: 'event_limit_reached' })).toBe('event_limit_reached')
    expect(eventErrorCode({ message: 'duplicate key value violates unique constraint' })).toBeNull()
    expect(eventErrorCode(null)).toBeNull()
  })

  it('has friendly English text for every error code', () => {
    for (const code of EVENT_ERROR_CODES) expect(events.errors[code], code).toBeTruthy()
  })
})

describe('Events English text', () => {
  it('names every community type, audience, food and language the forms offer', () => {
    for (const t of COMMUNITY_TYPES) { expect(events.type[t], t).toBeTruthy(); expect(events.typeHelp[t], t).toBeTruthy() }
    for (const a of EVENT_AUDIENCES) { expect(events.audience[a], a).toBeTruthy(); expect(events.audienceHelp[a], a).toBeTruthy() }
    for (const f of EVENT_FOODS) expect(events.food[f], f).toBeTruthy()
    for (const l of EVENT_LANGUAGES) expect(events.language[l], l).toBeTruthy()
  })

  it('has a label for every status, plan, prayer and review flag', () => {
    for (const s of ['pending', 'verified', 'rejected', 'suspended', 'draft', 'approved', 'cancelled', 'hidden']) expect(events.status[s], s).toBeTruthy()
    for (const p of ['free', 'plus', 'campus']) expect(events.plan[p], p).toBeTruthy()
    for (const p of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']) expect(events.prayer[p], p).toBeTruthy()
    for (const f of ['first_event', 'lucky_draw_text', 'alcohol_text', 'unlisted_venue', 'cover_image']) expect(events.flags[f], f).toBeTruthy()
  })
})
