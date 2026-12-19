import { describe, it, expect, vi, beforeEach } from 'vitest'

const setSession = vi.fn()
const getSession = vi.fn()
vi.mock('@/plugins/supabaseClient', () => ({
    supabase: { auth: { setSession: (a: unknown) => setSession(a), getSession: () => getSession() } },
}))
const completeLineLogin = vi.fn()
vi.mock('@/composables/useLineLogin', () => ({
    completeLineLogin: (...a: unknown[]) => completeLineLogin(...a),
}))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (key: string) => key } } }))
const present = vi.fn()
const createToast = vi.fn(async (_options: unknown) => ({ present }))
vi.mock('@ionic/vue', () => ({ toastController: { create: (o: unknown) => createToast(o) } }))

import { completeAuthCallback } from '@/services/authCallback'
import { useSignInProgress, failSignIn, holdSignInUntil } from '@/composables/useSignInProgress'

const { signingIn } = useSignInProgress()
const router = { isReady: vi.fn(async () => {}), push: vi.fn(async () => {}) }
const GOOGLE_OK = 'myapp://callback#access_token=a&refresh_token=r'
const LINE_OK = 'myapp://callback?code=c&state=s'

describe('completeAuthCallback', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        failSignIn()
        getSession.mockResolvedValue({ data: { session: null } })
        setSession.mockResolvedValue({ error: null })
    })

    it('shows progress while the Google session is set, then hides it', async () => {
        let during = false
        setSession.mockImplementation(async () => { during = signingIn.value; return { error: null } })
        await completeAuthCallback(GOOGLE_OK, router)
        expect(setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' })
        expect(during).toBe(true)
        expect(signingIn.value).toBe(false)
        expect(createToast).not.toHaveBeenCalled()
    })

    it('keeps progress up while the post-sign-in navigation is still running', async () => {
        // main.ts starts navigating from SIGNED_IN, which fires inside setSession
        setSession.mockImplementation(async () => { holdSignInUntil(new Promise(() => {})); return { error: null } })
        await completeAuthCallback(GOOGLE_OK, router)
        expect(signingIn.value).toBe(true)
    })

    it('hides progress and shows a toast when the session is refused', async () => {
        setSession.mockResolvedValue({ error: new Error('bad token') })
        await completeAuthCallback(GOOGLE_OK, router)
        expect(signingIn.value).toBe(false)
        expect(createToast).toHaveBeenCalledWith(expect.objectContaining({ message: 'auth.signInFailed', color: 'danger' }))
        expect(present).toHaveBeenCalled()
    })

    it('hides progress and shows a toast when setting the session throws', async () => {
        setSession.mockRejectedValue(new Error('offline'))
        await completeAuthCallback(GOOGLE_OK, router)
        expect(signingIn.value).toBe(false)
        expect(createToast).toHaveBeenCalled()
    })

    it('finishes a LINE sign-in and navigates before hiding progress', async () => {
        completeLineLogin.mockResolvedValue('/scan')
        await completeAuthCallback(LINE_OK, router)
        expect(completeLineLogin).toHaveBeenCalledWith('c', 's', { native: true })
        expect(router.push).toHaveBeenCalledWith('/scan')
        await new Promise(resolve => setTimeout(resolve))
        expect(signingIn.value).toBe(false)
    })

    it('shows a toast when LINE fails, unless the user is already signed in', async () => {
        completeLineLogin.mockRejectedValue(new Error('expired'))
        await completeAuthCallback(LINE_OK, router)
        expect(signingIn.value).toBe(false)
        expect(createToast).toHaveBeenCalledTimes(1)

        // the same link delivered twice: the second attempt fails after the first signed in
        getSession.mockResolvedValue({ data: { session: { user: { id: 'u' } } } })
        await completeAuthCallback(LINE_OK, router)
        expect(createToast).toHaveBeenCalledTimes(1)
    })

    it('still shows the toast to a guest whose scan session is open', async () => {
        getSession.mockResolvedValue({ data: { session: { user: { id: 'g', is_anonymous: true } } } })
        setSession.mockResolvedValue({ error: new Error('bad token') })
        await completeAuthCallback(GOOGLE_OK, router)
        expect(createToast).toHaveBeenCalled()
    })

    it('stays quiet when the user cancels', async () => {
        await completeAuthCallback('myapp://callback#error=access_denied', router)
        await completeAuthCallback('myapp://callback?error=ACCESS_DENIED&state=s', router)
        expect(signingIn.value).toBe(false)
        expect(createToast).not.toHaveBeenCalled()
        expect(setSession).not.toHaveBeenCalled()
    })

    it('shows a toast for a provider error that is not a cancel', async () => {
        await completeAuthCallback('myapp://callback#error=server_error&error_description=boom', router)
        expect(signingIn.value).toBe(false)
        expect(createToast).toHaveBeenCalled()
    })
})
