import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'

const state = vi.hoisted(() => ({ log: vi.fn(), push: vi.fn() }))
vi.mock('vue-i18n', () => ({
    useI18n: () => ({ t: (key: string) => `tr:${key}` }),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: state.push }) }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: state.log } }))

import GuestSignInCard from '@/components/scan/GuestSignInCard.vue'

const IonButton = { template: '<button @click="$emit(\'click\')"><slot /></button>' }
const mountIt = () => mount(GuestSignInCard, { global: { stubs: { IonButton, IonIcon: true } } })

describe('GuestSignInCard', () => {
    beforeEach(() => {
        state.log.mockClear()
        state.push.mockClear()
    })

    it('shows the translated title and button', () => {
        const w = mountIt()
        expect(w.find('h3').text()).toBe('tr:guestScan.signInTitle')
        expect(w.find('button').text()).toBe('tr:guestScan.signInButton')
    })

    it('goes to sign in with a redirect back to /scan when pressed', async () => {
        const w = mountIt()
        await w.find('button').trigger('click')
        expect(state.push).toHaveBeenCalledWith({ path: '/login', query: { redirect: '/scan' } })
        expect(state.log).toHaveBeenCalledWith('guest_scan_signin_tapped', {})
    })
})
