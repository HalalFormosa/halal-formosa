import { describe, it, expect } from 'vitest'
import { checkInOpen, doorPayload, parseDoorPayload, parsePassPayload, passPayload } from '@/utils/eventQr'

const id = '3f2b6c1e-9a47-4d0b-8c55-1e2f3a4b5c6d'
const uid = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'

describe('QR payloads', () => {
  it('round-trips a door code', () => {
    expect(parseDoorPayload(doorPayload(id, 'abcdef012345'))).toEqual({ eventId: id, code: 'abcdef012345' })
  })
  it('round-trips a pass', () => {
    const pass = `${uid}.0123456789abcdef0123`
    expect(parsePassPayload(passPayload(pass))).toEqual({ pass })
    // short on purpose: the longer form with the event id did not scan reliably
    expect(passPayload(pass).length).toBeLessThan(70)
  })
  it('rejects anything else, including a product barcode and a door code that is too short', () => {
    expect(parseDoorPayload('4710088412345')).toBeNull()
    expect(parseDoorPayload(`hfe:1:${id}:abc`)).toBeNull()
    expect(parseDoorPayload(`hfe:2:${id}:abcdef012345`)).toBeNull()
    expect(parsePassPayload(doorPayload(id, 'abcdef012345'))).toBeNull()
  })
  it('does not accept a door code as a pass or the other way round', () => {
    expect(parseDoorPayload(passPayload(`${uid}.0123456789abcdef0123`))).toBeNull()
  })
})

describe('checkInOpen', () => {
  const s = '2027-02-18T10:00:00Z'
  const e = '2027-02-18T12:00:00Z'
  it('opens 30 minutes before the start and closes 60 minutes after the end', () => {
    expect(checkInOpen(s, e, Date.parse('2027-02-18T09:29:00Z'))).toBe(false)
    expect(checkInOpen(s, e, Date.parse('2027-02-18T09:31:00Z'))).toBe(true)
    expect(checkInOpen(s, e, Date.parse('2027-02-18T12:59:00Z'))).toBe(true)
    expect(checkInOpen(s, e, Date.parse('2027-02-18T13:01:00Z'))).toBe(false)
  })
})
