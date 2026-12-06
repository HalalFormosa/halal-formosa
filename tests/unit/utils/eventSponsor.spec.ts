import { describe, it, expect } from 'vitest'
import { isHttpUrl, isMonday } from '@/utils/eventSponsor'

describe('isMonday', () => {
  it('accepts a Monday and rejects other days and bad input', () => {
    expect(isMonday('2026-12-07')).toBe(true)
    expect(isMonday('2026-12-08')).toBe(false)
    expect(isMonday('2026-12-06')).toBe(false)
    expect(isMonday('')).toBe(false)
    expect(isMonday('07/12/2026')).toBe(false)
  })
})

describe('isHttpUrl', () => {
  it('allows empty and http(s) links only', () => {
    expect(isHttpUrl('')).toBe(true)
    expect(isHttpUrl('https://example.com/a.png')).toBe(true)
    expect(isHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isHttpUrl('ftp://x.com')).toBe(false)
    expect(isHttpUrl('https://a b.com')).toBe(false)
  })
})
