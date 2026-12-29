import { describe, expect, it, vi } from 'vitest'
import { eventPath, eventSlug, parseEventRef, rememberEventId, resolvedEventId } from '@/utils/eventLink'

const id = 'd99631f8-6e23-4343-bcd2-e5907c15f8a6'

describe('eventSlug', () => {
  it('joins the title words and the first 8 characters of the id', () => {
    expect(eventSlug('Friday Halaqah: Sisters & Brothers!', id)).toBe('friday-halaqah-sisters-brothers-d99631f8')
  })
  it('drops accents and Chinese characters, keeping the Latin words', () => {
    expect(eventSlug('Café 開齋 Iftar', id)).toBe('cafe-iftar-d99631f8')
  })
  it('is just the short id when the title has no Latin letters', () => {
    expect(eventSlug('開齋聚餐', id)).toBe('d99631f8')
  })
  it('keeps a long title short', () => {
    expect(eventSlug('word '.repeat(40), id).length).toBeLessThanOrEqual(69)
  })
})

describe('parseEventRef', () => {
  it('reads a full id, old links included', () => {
    expect(parseEventRef(id)).toEqual({ id })
  })
  it('reads the short id at the end of a slug, or on its own', () => {
    expect(parseEventRef('friday-halaqah-d99631f8')).toEqual({ prefix: 'd99631f8' })
    expect(parseEventRef('D99631F8')).toEqual({ prefix: 'd99631f8' })
  })
  it('rejects anything else', () => {
    expect(parseEventRef('friday-halaqah')).toBeNull()
    expect(parseEventRef('e1')).toBeNull()
  })
})

describe('eventPath', () => {
  it('keeps full-id links until slug links are switched on', () => {
    expect(eventPath({ id, title: 'Iftar' })).toBe(`/event/${id}`)
    expect(eventPath({ id, title: 'Iftar' }, true)).toBe('/event/iftar-d99631f8')
  })
})

describe('rememberEventId', () => {
  it('looks a slug up once and hands the full id to the pages', async () => {
    const find = vi.fn().mockResolvedValue(id)
    await rememberEventId('iftar-d99631f8', find)
    await rememberEventId('iftar-d99631f8', find)
    expect(find).toHaveBeenCalledTimes(1)
    expect(resolvedEventId('iftar-d99631f8')).toBe(id)
  })
  it('does not look up a full id, and leaves an unknown slug as it is', async () => {
    const find = vi.fn().mockRejectedValue(new Error('offline'))
    await rememberEventId(id, find)
    expect(find).not.toHaveBeenCalled()
    await rememberEventId('gone-00000000', find)
    expect(resolvedEventId('gone-00000000')).toBe('gone-00000000')
  })
})
