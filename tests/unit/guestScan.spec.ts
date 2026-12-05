// @vitest-environment node
import { describe, it, expect } from 'vitest'
import {
  clientIp,
  hashIp,
  cleanDeviceId,
  guestRefusalBody,
  tokenClaimsAnonymous,
} from '../../supabase/functions/_shared/guestScan'

// a JWT-shaped string (header.payload.signature) with the given payload; the signature is never checked here
const fakeJwt = (payload: unknown) =>
  ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.')

describe('guestScan helpers', () => {
  it('clientIp takes the last x-forwarded-for address (the one our proxy appended)', () => {
    const h = new Headers({ 'x-forwarded-for': ' 10.0.0.1, 10.0.0.2 , 203.0.113.7 ' })
    expect(clientIp(h)).toBe('203.0.113.7')
  })

  it('clientIp ignores a spoofed first x-forwarded-for entry', () => {
    const h = new Headers({ 'x-forwarded-for': '1.1.1.1, 203.0.113.7' })
    expect(clientIp(h)).toBe('203.0.113.7')
  })

  it('clientIp prefers cf-connecting-ip over x-real-ip and x-forwarded-for', () => {
    const h = new Headers({
      'cf-connecting-ip': ' 198.51.100.9 ',
      'x-real-ip': '198.51.100.20',
      'x-forwarded-for': '1.1.1.1, 203.0.113.7',
    })
    expect(clientIp(h)).toBe('198.51.100.9')
  })

  it('clientIp prefers x-real-ip over x-forwarded-for', () => {
    const h = new Headers({ 'x-real-ip': ' 198.51.100.20 ', 'x-forwarded-for': '1.1.1.1, 203.0.113.7' })
    expect(clientIp(h)).toBe('198.51.100.20')
  })

  it('clientIp skips blank preferred headers', () => {
    const h = new Headers({ 'cf-connecting-ip': '  ', 'x-real-ip': '', 'x-forwarded-for': '1.1.1.1, 203.0.113.7' })
    expect(clientIp(h)).toBe('203.0.113.7')
  })

  it('clientIp is empty without the headers', () => {
    expect(clientIp(new Headers())).toBe('')
    expect(clientIp(new Headers({ 'x-forwarded-for': '  ' }))).toBe('')
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.7, ' }))).toBe('203.0.113.7')
  })

  it('hashIp is stable and salted', async () => {
    const a = await hashIp('203.0.113.7', 'salt-one')
    const b = await hashIp('203.0.113.7', 'salt-one')
    const c = await hashIp('203.0.113.7', 'salt-two')
    expect(a).toBe(b)
    expect(a).not.toBe(c)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(a).not.toContain('203')
    expect(await hashIp('', 'salt-one')).toBe('')
  })

  it('hashIp is the hex SHA-256 of salt:ip', async () => {
    // sha256("s:1.2.3.4")
    const { createHash } = await import('node:crypto')
    const expected = createHash('sha256').update('s:1.2.3.4').digest('hex')
    expect(await hashIp('1.2.3.4', 's')).toBe(expected)
  })

  it('cleanDeviceId rejects spaces and symbols', () => {
    expect(cleanDeviceId('  abc-DEF_1.2  ')).toBe('abc-DEF_1.2')
    expect(cleanDeviceId('abc def')).toBe('')
    expect(cleanDeviceId("abc';drop")).toBe('')
    expect(cleanDeviceId('ab/c')).toBe('')
    expect(cleanDeviceId('')).toBe('')
    expect(cleanDeviceId(null)).toBe('')
  })

  it('cleanDeviceId caps length at 100', () => {
    expect(cleanDeviceId('a'.repeat(100))).toBe('a'.repeat(100))
    expect(cleanDeviceId('a'.repeat(101))).toBe('')
  })

  it('guestRefusalBody carries the reason', () => {
    expect(guestRefusalBody('cap')).toEqual({ error: 'guest_scan_limit', reason: 'cap' })
    expect(guestRefusalBody('used')).toEqual({ error: 'guest_scan_limit', reason: 'used' })
  })

  it('tokenClaimsAnonymous reads the is_anonymous claim only', () => {
    expect(tokenClaimsAnonymous(fakeJwt({ sub: 'u', is_anonymous: true }))).toBe(true)
    expect(tokenClaimsAnonymous(fakeJwt({ sub: 'u', is_anonymous: false }))).toBe(false)
    expect(tokenClaimsAnonymous(fakeJwt({ role: 'anon' }))).toBe(false)
    expect(tokenClaimsAnonymous(fakeJwt({ is_anonymous: 'true' }))).toBe(false)
    expect(tokenClaimsAnonymous('')).toBe(false)
    expect(tokenClaimsAnonymous('not-a-jwt')).toBe(false)
    expect(tokenClaimsAnonymous('a.!!!.c')).toBe(false)
  })
})
