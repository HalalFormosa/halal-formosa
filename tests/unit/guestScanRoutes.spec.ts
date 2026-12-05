import { describe, it, expect } from 'vitest'
import { guestMainScanRedirect } from '@/utils/guestAwareness'

const member = { id: 'u1', is_anonymous: false }
const guest = { id: 'g1', is_anonymous: true }

describe('guestMainScanRedirect', () => {
    it('sends a guest on Auto Capture or Live Scan back to /scan', () => {
        expect(guestMainScanRedirect('/scan/auto', guest)).toBe('/scan')
        expect(guestMainScanRedirect('/scan/live', guest)).toBe('/scan')
    })

    it('leaves a guest on the main scanner and the barcode scanner', () => {
        expect(guestMainScanRedirect('/scan', guest)).toBeNull()
        expect(guestMainScanRedirect('/scan/barcode', guest)).toBeNull()
    })

    it('leaves members and visitors alone', () => {
        expect(guestMainScanRedirect('/scan/auto', member)).toBeNull()
        expect(guestMainScanRedirect('/scan/live', member)).toBeNull()
        expect(guestMainScanRedirect('/scan/live', null)).toBeNull()
    })
})
