import { describe, it, expect } from 'vitest'
import { detectPhoneLocale } from '@/utils/detectLocale'

describe('detectPhoneLocale', () => {
    it('maps Chinese variants to Traditional', () => {
        for (const l of ['zh-TW', 'zh-HK', 'zh-Hant-TW', 'zh-CN', 'zh-Hans']) expect(detectPhoneLocale([l])).toBe('zh')
    })
    it('maps Indonesian, Filipino and Malay', () => {
        expect(detectPhoneLocale(['in-ID'])).toBe('id')
        expect(detectPhoneLocale(['id'])).toBe('id')
        expect(detectPhoneLocale(['fil-PH'])).toBe('tl')
        expect(detectPhoneLocale(['ms-BN'])).toBe('ms-bn')
        expect(detectPhoneLocale(['ms-MY'])).toBe('ms')
    })
    it('uses the first supported language and falls back to English', () => {
        expect(detectPhoneLocale(['de-DE', 'ja-JP'])).toBe('ja')
        expect(detectPhoneLocale(['de-DE'])).toBe('en')
        expect(detectPhoneLocale(undefined)).toBe('en')
    })
})
