import { describe, it, expect } from 'vitest'
import { countryName } from '@/lib/countryName'

describe('countryName', () => {
    it('gives English names', () => {
        expect(countryName('TW', 'en')).toBe('Taiwan')
        expect(countryName('id', 'en')).toBe('Indonesia')
    })

    it('gives Traditional Chinese for the app locale "zh"', () => {
        expect(countryName('TW', 'zh')).toBe('台灣')
        expect(countryName('ID', 'zh')).toBe('印尼')
        expect(countryName('MY', 'zh')).toBe('馬來西亞')
    })

    it('covers countries that were not in the old 25-country list', () => {
        expect(countryName('NZ', 'en')).toBe('New Zealand')
        expect(countryName('NZ', 'zh')).toBe('紐西蘭')
    })

    it('falls back to the code when it is not a country', () => {
        expect(countryName('ZZZ', 'en')).toBe('ZZZ')
        expect(countryName('', 'en')).toBe('')
    })
})
