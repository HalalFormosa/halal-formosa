import { describe, it, expect } from 'vitest'
import { placeMapsUrl } from './mapsLink'

describe('placeMapsUrl', () => {
    it('searches by name and address, centred on the saved pin (same as Place details "Open")', () => {
        const url = placeMapsUrl({ name: 'Mr Mo BBQ', address: '1 Main St, Taipei', lat: 25.03, lng: 121.56 })
        expect(url).toBe(
            'https://www.google.com/maps/search/?api=1&query=Mr%20Mo%20BBQ%201%20Main%20St%2C%20Taipei&center=25.03,121.56&zoom=16',
        )
    })

    it('uses the name alone when there is no address', () => {
        expect(placeMapsUrl({ name: 'Mosque', address: null, lat: 1, lng: 2 })).toContain('query=Mosque&center=1,2')
    })

    it('encodes characters that would break the link', () => {
        const url = placeMapsUrl({ name: 'A&B #1', lat: 1, lng: 2 })
        expect(url).toContain('query=A%26B%20%231&')
    })
})
