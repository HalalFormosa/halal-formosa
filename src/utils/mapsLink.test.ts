import { describe, it, expect } from 'vitest'
import { placeMapsUrl, districtOf } from './mapsLink'

describe('placeMapsUrl', () => {
    it('searches the name around the saved pin when the address has no district', () => {
        const url = placeMapsUrl({ name: 'Mr Mo BBQ', address: '1 Main St, Taipei', lat: 25.03, lng: 121.56 })
        expect(url).toBe('https://www.google.com/maps/search/Mr%20Mo%20BBQ/@25.03,121.56,18z')
    })

    it('adds the district so chain branches narrow to one', () => {
        const url = placeMapsUrl({ name: 'Delhi X Press', address: 'No. 7, Songgao Rd, Xinyi District, Taipei City', lat: 25.04, lng: 121.56 })
        expect(url).toContain('/search/Delhi%20X%20Press%20Xinyi%20District/@25.04,121.56,')
    })

    it('encodes characters that would break the link', () => {
        const url = placeMapsUrl({ name: 'A&B #1/2', lat: 1, lng: 2 })
        expect(url).toContain('/search/A%26B%20%231%2F2/@1,2,')
    })

    it('finds the district in English and Chinese addresses', () => {
        expect(districtOf('No. 3, Beiping W Rd, Zhongzheng District, Taipei City')).toBe('Zhongzheng District')
        expect(districtOf('台北市信義區松高路')).toBe('信義區')
        expect(districtOf('1 Main St')).toBe('')
        expect(districtOf(null)).toBe('')
    })
})
