import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const verifyOtp = vi.fn()
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: { verifyOtp: (a: unknown) => verifyOtp(a) } } }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))

import VerifyEmailCodeModal from '@/components/auth/VerifyEmailCodeModal.vue'
import { useSignInProgress, failSignIn } from '@/composables/useSignInProgress'

const { signingIn } = useSignInProgress()

async function submitCode() {
    const wrapper = mount(VerifyEmailCodeModal, {
        props: { isOpen: true, email: 'someone@example.test' },
        global: {
            mocks: { $t: (key: string) => key },
            stubs: { IonModal: { template: '<div><slot /></div>' }, IonInput: { name: 'IonInput', template: '<input />' } },
        },
    })
    wrapper.findComponent({ name: 'IonInput' }).vm.$emit('ionInput', { detail: { value: '123456' }, target: null })
    await flushPromises()
    return wrapper
}

describe('VerifyEmailCodeModal sign-in progress', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        failSignIn()
    })

    it('shows progress while a correct code signs the user in', async () => {
        let during = false
        verifyOtp.mockImplementation(async () => { during = signingIn.value; return { error: null } })
        const wrapper = await submitCode()
        expect(during).toBe(true)
        expect(signingIn.value).toBe(false)
        expect(wrapper.emitted('verified')).toBeTruthy()
    })

    it('hides progress and shows the error for a wrong code', async () => {
        verifyOtp.mockResolvedValue({ error: new Error('invalid') })
        const wrapper = await submitCode()
        expect(signingIn.value).toBe(false)
        expect(wrapper.text()).toContain('auth.verifyEmail.invalidCode')
    })

    it('hides progress when the check throws', async () => {
        verifyOtp.mockRejectedValue(new Error('offline'))
        const wrapper = await submitCode()
        expect(signingIn.value).toBe(false)
        expect(wrapper.text()).toContain('auth.signInFailed')
    })
})
