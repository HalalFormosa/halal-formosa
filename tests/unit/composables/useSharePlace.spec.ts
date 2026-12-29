import { describe, it, expect, vi, beforeEach } from 'vitest'
import useSharePlace from '@/composables/useSharePlace'

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web', isNativePlatform: () => false } }))

// A saved link as copied from the address bar; the second hex number after !1s is Google's listing id.
const PLACE_PAGE = 'https://www.google.com/maps/place/Cafe/data=!4m7!3m6!1s0x3442a9e7cc7e386f:0xb88a76031a31bdcd!8m2!3d25.04!4d121.51'

describe('useSharePlace', () => {
    const share = vi.fn().mockResolvedValue(undefined)

    beforeEach(() => {
        share.mockClear()
        vi.stubGlobal('navigator', { share })
    })

    const sharedText = async (google_maps_url: string | null) => {
        await useSharePlace().sharePlace({ name: 'Kuo Zang', type: 'Halal Restaurant', lat: 25.0426, lng: 121.4247, google_maps_url })
        return share.mock.calls[0][0].text as string
    }

    it('sends the saved Google Maps link, not a bare coordinate', async () => {
        const text = await sharedText('https://maps.app.goo.gl/1ursen29MrVNfH6x5')
        expect(text).toContain('https://maps.app.goo.gl/1ursen29MrVNfH6x5')
        expect(text).not.toContain('?q=25.0426')
    })

    it('shortens a long place page link to the same listing', async () => {
        const text = await sharedText(PLACE_PAGE)
        expect(text).toContain('https://www.google.com/maps?cid=13297570605461257677\n')
        expect(text).not.toContain('/maps/place/')
    })

    it('searches by name when no link is saved', async () => {
        const text = await sharedText(null)
        expect(text).toContain('https://www.google.com/maps/search/Kuo%20Zang/@25.0426,121.4247,18z')
    })
})
