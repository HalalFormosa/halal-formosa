import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toastCreate, toastPresent, confetti, user } = vi.hoisted(() => ({
    toastCreate: vi.fn(),
    toastPresent: vi.fn(),
    confetti: vi.fn(),
    user: { value: null as any },
}))

vi.mock('@ionic/vue', () => ({ toastController: { create: toastCreate } }))
vi.mock('@/composables/userProfile', () => ({ currentUser: user }))
vi.mock('@/composables/usePoints', () => ({ fireConfetti: confetti }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (k: string) => k } } }))
vi.mock('@/utils/firstOpen', () => ({ getFirstOpenAt: () => 1 }))

import { celebrateFirstScan } from '@/composables/useFirstScanCelebration'

beforeEach(() => {
    localStorage.clear()
    toastCreate.mockReset().mockResolvedValue({ present: toastPresent })
    toastPresent.mockClear()
    confetti.mockClear()
    user.value = { id: 'u1', created_at: new Date().toISOString() }
})

describe('celebrateFirstScan', () => {
    it('shows the toast on a new account\'s first scan when the tour is not on the colours step', async () => {
        await celebrateFirstScan('Halal')
        expect(toastCreate).toHaveBeenCalledTimes(1)
        expect(confetti).toHaveBeenCalledTimes(1)
    })

    it('skips the toast but still fires confetti for Halal when the colours step is active', async () => {
        localStorage.setItem('hf_tour_state', JSON.stringify({ status: 'active', step: 'verdict-colors' }))
        await celebrateFirstScan('Halal')
        expect(toastCreate).not.toHaveBeenCalled()
        expect(confetti).toHaveBeenCalledTimes(1)
    })

    it('still celebrates only once per account', async () => {
        await celebrateFirstScan('Halal')
        await celebrateFirstScan('Halal')
        expect(toastCreate).toHaveBeenCalledTimes(1)
    })
})
