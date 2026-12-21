import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { useQiblaCompass } from '@/composables/useQiblaCompass'
import { magneticDeclination } from '@/utils/qibla/wmm'
import { angleDiff } from '@/utils/qibla/geodesy'

vi.mock('@ionic/vue', () => ({
    onIonViewWillLeave: vi.fn()
}))

const TAIPEI = { lat: 25.0330, lng: 121.5654, source: 'gps' as const }

function fire(type: string, props: Record<string, unknown>) {
    const ev = new Event(type)
    Object.assign(ev, { alpha: null, beta: 0, gamma: 0, absolute: false, ...props })
    window.dispatchEvent(ev)
}

describe('useQiblaCompass', () => {
    beforeEach(() => {
        vi.useFakeTimers()
        delete (window as any).DeviceOrientationEvent
        ;(window as any).DeviceOrientationEvent = function DeviceOrientationEvent() {}
    })
    afterEach(() => {
        vi.useRealTimers()
    })

    it('computes the ellipsoidal Qibla and declination when a location arrives', () => {
        const c = useQiblaCompass()
        c.setLocation(TAIPEI)
        expect(c.qiblaBearing.value!).toBeGreaterThan(286)
        expect(c.qiblaBearing.value!).toBeLessThan(287.2)
        expect(c.distanceKm.value!).toBeGreaterThan(8200)
        expect(c.declination.value).toBeLessThan(-3.5)
        expect(c.status.value).toBe('starting')
    })

    it('turns a magnetic iOS heading into a true heading', async () => {
        const c = useQiblaCompass()
        c.setLocation(TAIPEI)
        await c.start()
        fire('deviceorientation', { webkitCompassHeading: 90, webkitCompassAccuracy: 5 })
        vi.advanceTimersByTime(150)
        expect(c.status.value).toBe('live')
        expect(c.source.value).toBe('ios-compass')
        const expected = 90 + magneticDeclination(TAIPEI.lat, TAIPEI.lng)
        expect(Math.abs(angleDiff(c.heading.value!, expected))).toBeLessThan(0.01)
        expect(c.reportedAccuracy.value).toBe(5)
        c.stop()
    })

    it('uses Android absolute orientation', async () => {
        const c = useQiblaCompass()
        c.setLocation(TAIPEI)
        await c.start()
        fire('deviceorientationabsolute', { alpha: 270, absolute: true })
        vi.advanceTimersByTime(150)
        expect(c.source.value).toBe('absolute')
        const expected = 90 + magneticDeclination(TAIPEI.lat, TAIPEI.lng)
        expect(Math.abs(angleDiff(c.heading.value!, expected))).toBeLessThan(0.01)
        c.stop()
    })

    it('never treats relative orientation as a compass', async () => {
        const c = useQiblaCompass()
        c.setLocation(TAIPEI)
        await c.start()
        fire('deviceorientation', { alpha: 123, absolute: false })
        vi.advanceTimersByTime(4100)
        expect(c.heading.value).toBeNull()
        expect(c.status.value).toBe('no-sensor')
        c.stop()
    })

    it('reports alignment with hysteresis', async () => {
        const c = useQiblaCompass()
        c.setLocation(TAIPEI)
        await c.start()
        const decl = magneticDeclination(TAIPEI.lat, TAIPEI.lng)
        const magneticForQibla = c.qiblaBearing.value! - decl

        // Feed the exact Qibla for a while so the filter settles
        for (let i = 0; i < 30; i++) {
            fire('deviceorientation', { webkitCompassHeading: magneticForQibla, webkitCompassAccuracy: 5 })
            vi.advanceTimersByTime(20)
        }
        vi.advanceTimersByTime(150)
        expect(c.aligned.value).toBe(true)
        c.stop()
    })

    it('shows the Enable button when iOS permission is not yet granted silently', async () => {
        ;(window as any).DeviceOrientationEvent = { requestPermission: vi.fn().mockRejectedValue(new Error('NotAllowedError')) }
        const c = useQiblaCompass()
        c.setLocation(TAIPEI)
        expect(c.status.value).toBe('needs-permission')
        await c.start(false)
        expect(c.status.value).toBe('needs-permission')
        await c.start(true)
        expect(c.status.value).toBe('denied')
    })
})
