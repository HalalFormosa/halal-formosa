import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'

import en from '@/locales/en.json'

const sub = vi.hoisted(() => ({ isDonor: null as any }))
vi.mock('@/composables/useSubscriptionStatus', async () => {
    const { ref } = await import('vue')
    sub.isDonor = ref(false)
    return { isDonor: sub.isDonor }
})

import ScanLimitsNotice from '@/components/scan/ScanLimitsNotice.vue'

const i18n = createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages: { en } })
const mountIt = (guestPerDay: number, freePerDay: number) =>
    mount(ScanLimitsNotice, { props: { guestPerDay, freePerDay }, global: { plugins: [i18n] } })

describe('ScanLimitsNotice', () => {
    beforeEach(() => {
        sub.isDonor.value = false
    })

    it('shows the guest and the signed-in limits and that Pro is unlimited', () => {
        const w = mountIt(1, 5)
        expect(w.text()).toBe('Not signed in: 1 scan a day. Signed in: 5 scans a day. Pro: unlimited.')
    })

    it('uses the plural form for more than one guest scan', () => {
        const w = mountIt(3, 5)
        expect(w.text()).toContain('Not signed in: 3 scans a day.')
    })

    it('uses the singular form for one scan', () => {
        const w = mountIt(1, 1)
        expect(w.text()).toContain('Signed in: 1 scan a day.')
    })

    it('is hidden for a Pro user', () => {
        sub.isDonor.value = true
        const w = mountIt(1, 5)
        expect(w.find('[data-testid="scan-limits-notice"]').exists()).toBe(false)
    })

    it('is shown to everyone else', () => {
        const w = mountIt(1, 5)
        expect(w.find('[data-testid="scan-limits-notice"]').exists()).toBe(true)
    })
})

