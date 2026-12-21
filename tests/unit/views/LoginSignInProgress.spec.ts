import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises, config } from '@vue/test-utils'

const appleSignIn = vi.fn()
// Vite turns the template's absolute image path into an import Node can't resolve on Windows.
vi.mock('/android-chrome-512x512.png', () => ({ default: '' }))
vi.mock('@capawesome/capacitor-apple-sign-in', () => ({
    AppleSignIn: { signIn: () => appleSignIn() },
    SignInScope: { Email: 'EMAIL', FullName: 'FULL_NAME' },
}))
const signInWithIdToken = vi.fn()
const signInWithOAuth = vi.fn()
const signInWithPassword = vi.fn()
const saveAppleName = vi.fn(async () => {})
vi.mock('@/plugins/supabaseClient', () => ({
    supabase: { auth: { signInWithIdToken: () => signInWithIdToken(), signInWithOAuth: () => signInWithOAuth(), signInWithPassword: () => signInWithPassword() } },
}))
vi.mock('@capacitor/core', () => ({
    Capacitor: { getPlatform: () => 'ios', isNativePlatform: () => true },
    registerPlugin: () => ({}),
}))
vi.mock('@capacitor/browser', () => ({ Browser: { open: vi.fn(async () => {}) } }))
const replace = vi.fn(async () => {})
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn(), replace }), useRoute: () => ({ query: {} }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@/composables/useRecaptcha', () => ({
    useRecaptcha: () => ({ loadScript: vi.fn(), execute: vi.fn(), isExecuting: false, isCaptchaEnabled: false, activeSiteKey: '' }),
}))
vi.mock('@/composables/useLineLogin', () => ({ startLineLogin: vi.fn() }))
vi.mock('@/components/LanguagePicker.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/auth/VerifyEmailCodeModal.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/components/scan/ScanLimitsNotice.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/composables/useAuthGate', () => ({
    useAuthGate: () => ({ reason: { value: null }, redirect: { value: null } }),
    saveAppleName: () => saveAppleName(),
}))
vi.mock('@/services/GuestScanService', () => ({ getGuestScanStatus: vi.fn(), isGuestUser: () => false }))
vi.mock('@/composables/userProfile', () => ({ currentUser: { value: null } }))
vi.mock('@/services/ScanLimitService', () => ({ DAILY_SCAN_LIMIT: 5 }))
vi.mock('@/i18n', () => ({ setAppLocale: vi.fn() }))

import LoginView from '@/views/auth/LoginView.vue'
import { useSignInProgress, failSignIn, holdSignInUntil } from '@/composables/useSignInProgress'

const { signingIn } = useSignInProgress()
config.global.mocks = { $t: (key: string) => key }

function deferred<T>() {
    let resolve!: (v: T) => void
    let reject!: (e: unknown) => void
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}

const button = (wrapper: ReturnType<typeof mount>, label: string) =>
    wrapper.findAll('button.social-pill').find(b => b.text() === label)!

async function mountReady() {
    const wrapper = mount(LoginView, { global: { stubs: { 'i18n-t': true } } })
    await flushPromises()
    return { wrapper, apple: button(wrapper, 'auth.continueWithApple'), google: button(wrapper, 'auth.continueWithGoogle') }
}

describe('LoginView sign-in progress', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        failSignIn()
    })

    it('shows progress from the moment Apple returns until navigation finishes, with buttons locked', async () => {
        const sheet = deferred<{ idToken: string }>()
        const exchange = deferred<{ error: null }>()
        appleSignIn.mockReturnValue(sheet.promise)
        signInWithIdToken.mockReturnValue(exchange.promise)
        const { apple, google } = await mountReady()

        await apple.trigger('click')
        expect(signingIn.value).toBe(false)
        expect(apple.attributes('disabled')).toBeDefined()
        expect(google.attributes('disabled')).toBeDefined()
        await apple.trigger('click')
        expect(appleSignIn).toHaveBeenCalledTimes(1)

        sheet.resolve({ idToken: 't' })
        await flushPromises()
        expect(signingIn.value).toBe(true)

        exchange.resolve({ error: null })
        await flushPromises()
        expect(replace).toHaveBeenCalledWith('/')
        expect(signingIn.value).toBe(false)
        expect(apple.attributes('disabled')).toBeUndefined()
    })

    it('stays up while the Apple name is saved, even after the sign-in redirect has finished', async () => {
        const naming = deferred<void>()
        appleSignIn.mockResolvedValue({ idToken: 't' })
        saveAppleName.mockReturnValueOnce(naming.promise)
        // main.ts redirects from SIGNED_IN, which fires inside signInWithIdToken
        signInWithIdToken.mockImplementation(async () => { holdSignInUntil(Promise.resolve()); return { error: null } })
        const { apple } = await mountReady()

        await apple.trigger('click')
        await flushPromises()
        expect(signingIn.value).toBe(true)

        naming.resolve()
        await flushPromises()
        expect(signingIn.value).toBe(false)
    })

    it('hides progress and shows the error when the token exchange fails', async () => {
        appleSignIn.mockResolvedValue({ idToken: 't' })
        signInWithIdToken.mockResolvedValue({ error: new Error('token rejected') })
        const { wrapper, apple } = await mountReady()

        await apple.trigger('click')
        await flushPromises()
        expect(signingIn.value).toBe(false)
        expect(wrapper.text()).toContain('token rejected')
        expect(apple.attributes('disabled')).toBeUndefined()
    })

    it('unlocks quietly when the user closes the Apple sheet', async () => {
        appleSignIn.mockRejectedValue(new Error('SIGN_IN_CANCELED'))
        const { wrapper, apple } = await mountReady()

        await apple.trigger('click')
        await flushPromises()
        expect(signingIn.value).toBe(false)
        expect(wrapper.text()).not.toContain('SIGN_IN_CANCELED')
        expect(apple.attributes('disabled')).toBeUndefined()
    })

    it('covers the email sign-in too, and hides when the password is wrong', async () => {
        const request = deferred<{ error: { code: string, message: string } }>()
        signInWithPassword.mockReturnValue(request.promise)
        const { wrapper, google } = await mountReady()

        await button(wrapper, 'auth.continueWithEmail').trigger('click')
        await wrapper.find('form').trigger('submit')
        await flushPromises()
        expect(signingIn.value).toBe(true)
        expect(google.attributes('disabled')).toBeDefined()

        request.resolve({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } })
        await flushPromises()
        expect(signingIn.value).toBe(false)
        expect(wrapper.text()).toContain('auth.invalidCredentials')
        expect(google.attributes('disabled')).toBeUndefined()
    })

    it('unlocks the buttons once the Google browser is open, so closing it leaves a usable screen', async () => {
        signInWithOAuth.mockResolvedValue({ data: { url: 'https://example.test' }, error: null })
        const { google } = await mountReady()

        await google.trigger('click')
        await flushPromises()
        expect(signingIn.value).toBe(false)
        expect(google.attributes('disabled')).toBeUndefined()
    })
})
