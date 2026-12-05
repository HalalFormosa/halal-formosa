import { describe, it, expect } from 'vitest'
import { placeMapsUrl } from './mapsLink'

describe('placeMapsUrl', () => {
    it('searches the name around the saved pin so a single match opens directly', () => {
        const url = placeMapsUrl({ name: 'Mr Mo BBQ', address: '1 Main St, Taipei', lat: 25.03, lng: 121.56 })
        expect(url).toBe('https://www.google.com/maps/search/Mr%20Mo%20BBQ/@25.03,121.56,18z')
    })

    it('encodes characters that would break the link', () => {
        const url = placeMapsUrl({ name: 'A&B #1/2', lat: 1, lng: 2 })
        expect(url).toContain('/search/A%26B%20%231%2F2/@1,2,')
    })
})
