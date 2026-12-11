import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = vi.hoisted(() => ({ native: true, getId: vi.fn() }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => state.native } }))
vi.mock('@capacitor/device', () => ({ Device: { getId: () => state.getId() } }))

import { DEVICE_ID_TIMEOUT_MS, deviceIdHeaders, resetDeviceIdCacheForTests } from '@/utils/deviceIdHeader'

describe('deviceIdHeaders', () => {
    beforeEach(() => {
        resetDeviceIdCacheForTests()
        state.native = true
        state.getId.mockReset()
    })

    it('sends no header on the web', async () => {
        state.native = false
        expect(await deviceIdHeaders()).toEqual({})
        expect(state.getId).not.toHaveBeenCalled()
    })

    it('sends the device id on native and asks the device once', async () => {
        state.getId.mockResolvedValue({ identifier: 'abc-123' })
        expect(await deviceIdHeaders()).toEqual({ 'x-device-id': 'abc-123' })
        expect(await deviceIdHeaders()).toEqual({ 'x-device-id': 'abc-123' })
        expect(state.getId).toHaveBeenCalledTimes(1)
    })

    it('sends nothing when the device id cannot be read, and tries again later', async () => {
        state.getId.mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce({ identifier: 'late' })
        expect(await deviceIdHeaders()).toEqual({})
        expect(await deviceIdHeaders()).toEqual({ 'x-device-id': 'late' })
    })

    it('gives up after a short wait when the device never answers, and does not keep the hang', async () => {
        vi.useFakeTimers()
        try {
            state.getId.mockReturnValueOnce(new Promise(() => {})).mockResolvedValueOnce({ identifier: 'later' })
            const pending = deviceIdHeaders()
            await vi.advanceTimersByTimeAsync(DEVICE_ID_TIMEOUT_MS)
            expect(await pending).toEqual({})
            expect(await deviceIdHeaders()).toEqual({ 'x-device-id': 'later' })
            expect(state.getId).toHaveBeenCalledTimes(2)
        } finally {
            vi.useRealTimers()
        }
    })
})
