import { describe, expect, it } from 'vitest'
import { halalCertLink } from '@/lib/halalCert'

const base = 'https://abc.supabase.co'
const url = `${base}/storage/v1/object/public/location-image/halal/6/cert.jpg`

describe('halalCertLink', () => {
  it('returns the uploaded certificate of a certified place', () => {
    expect(halalCertLink('certified', url, base)).toBe(url)
  })

  it('hides it unless the certified status was approved', () => {
    for (const status of [null, undefined, 'self_reported', 'muslim_friendly']) {
      expect(halalCertLink(status, url, base)).toBeNull()
    }
  })

  it('returns nothing without a certificate', () => {
    expect(halalCertLink('certified', null, base)).toBeNull()
    expect(halalCertLink('certified', '', base)).toBeNull()
  })

  // The column is owner-editable, so only our own certificate uploads are opened.
  it('rejects links that are not our certificate uploads', () => {
    expect(halalCertLink('certified', 'https://evil.example/storage/v1/object/public/location-image/halal/6/x.jpg', base)).toBeNull()
    expect(halalCertLink('certified', `${base}/storage/v1/object/public/other/x.jpg`, base)).toBeNull()
    expect(halalCertLink('certified', `${base}/storage/v1/object/public/location-image/halal/../x.jpg`, base)).toBeNull()
    expect(halalCertLink('certified', 'javascript:alert(1)', base)).toBeNull()
    expect(halalCertLink('certified', 'not a url', base)).toBeNull()
  })
})
