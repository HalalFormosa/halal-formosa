import { describe, it, expect, vi, beforeEach } from 'vitest'

const state = vi.hoisted(() => ({ native: true, getId: vi.fn() }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => state.native } }))
vi.mock('@capacitor/device', () => ({ Device: { getId: () => state.getId() } }))

import { deviceIdHeaders, resetDeviceIdCacheForTests } from '@/utils/deviceIdHeader'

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
})
