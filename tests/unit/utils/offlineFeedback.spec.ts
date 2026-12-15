import { describe, it, expect, vi, beforeEach } from 'vitest'

const createToast = vi.fn()
const presentToast = vi.fn().mockResolvedValue(undefined)
const mockMarkOffline = vi.fn()
let online = true

vi.mock('@ionic/vue', () => ({
    toastController: {
        create: (...args: any[]) => {
            createToast(...args)
            return Promise.resolve({ present: presentToast })
        },
    },
}))

vi.mock('@/i18n', () => ({
    i18n: {
        global: {
            t: (key: string) => key,
        },
    },
}))

vi.mock('@/utils/connectivity', () => ({
    isDeviceOnline: () => online,
    markOffline: (...args: any[]) => mockMarkOffline(...args),
}))

describe('offlineFeedback', () => {
    beforeEach(() => {
        vi.resetModules()
        createToast.mockClear()
        presentToast.mockClear()
        mockMarkOffline.mockClear()
        online = true
    })

    it('marks the persistent offline banner instead of spamming a toast for network errors', async () => {
        const { notifyFetchError } = await import('@/utils/offlineFeedback')
        online = false
        await notifyFetchError(new TypeError('Failed to fetch'))

        expect(mockMarkOffline).toHaveBeenCalledTimes(1)
        expect(createToast).not.toHaveBeenCalled()
    })

    it('presents non-network API errors as a top toast', async () => {
        const { notifyFetchError } = await import('@/utils/offlineFeedback')
        online = true
        await notifyFetchError({ message: 'Server error 500' })

        expect(mockMarkOffline).not.toHaveBeenCalled()
        expect(createToast).toHaveBeenCalledWith(
            expect.objectContaining({
                message: 'Server error 500',
                color: 'danger',
                position: 'top',
            })
        )
        expect(presentToast).toHaveBeenCalledTimes(1)
    })

    it('presents slow-connection toast at the top', async () => {
        const { notifySlowConnection } = await import('@/utils/offlineFeedback')
        await notifySlowConnection()

        expect(createToast).toHaveBeenCalledWith(
            expect.objectContaining({
                message: 'explore.slowConnection',
                color: 'medium',
                position: 'top',
            })
        )
        expect(presentToast).toHaveBeenCalledTimes(1)
    })

    it('detects network errors even when device reports online', async () => {
        const { isNetworkError } = await import('@/utils/offlineFeedback')
        online = true
        expect(isNetworkError({ message: 'TypeError: Failed to fetch' })).toBe(true)
        expect(isNetworkError({ message: 'Request timed out' })).toBe(true)
        expect(isNetworkError({ message: 'Permission denied' })).toBe(false)
    })
})
