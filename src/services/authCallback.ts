import { toastController } from '@ionic/vue'
import { supabase } from '@/plugins/supabaseClient'
import { completeLineLogin } from '@/composables/useLineLogin'
import { beginSignIn, endSignIn, failSignIn, holdSignInUntil } from '@/composables/useSignInProgress'
import { i18n } from '@/i18n'
import { isMemberSession } from '@/utils/guestAwareness'

interface CallbackRouter {
    isReady(): Promise<unknown>
    push(to: string): Promise<unknown>
}

async function reportSignInFailure(reason: unknown) {
    failSignIn()
    console.warn('⚠️ [DeepLink] Sign-in failed:', reason)
    try {
        // The same link can be delivered twice on a cold start; the second try fails
        // although the first one already signed the user in.
        const { data } = await supabase.auth.getSession()
        // A guest scan session is not signed in, so the toast still shows for it.
        if (isMemberSession(data.session)) return
        const toast = await toastController.create({
            message: String(i18n.global.t('auth.signInFailed')),
            duration: 3000,
            color: 'danger',
            position: 'bottom',
        })
        await toast.present()
    } catch { /* toast is best-effort */ }
}

/**
 * Finishes a native Google or LINE sign-in from the myapp://callback link, keeping
 * the "Signing you in…" overlay up until the app has moved on.
 */
export async function completeAuthCallback(url: string, router: CallbackRouter): Promise<void> {
    try {
        const urlObj = new URL(url)
        const hash = new URLSearchParams(urlObj.hash.substring(1))
        const query = urlObj.searchParams

        // Google: Supabase returns the session in the hash.
        const access_token = hash.get('access_token')
        const refresh_token = hash.get('refresh_token')
        // LINE: bounces back with ?code=&state= (see LineNativeCallbackView.vue) since
        // LINE can't redirect to a custom scheme directly.
        const code = query.get('code')
        const state = query.get('state')

        if (access_token && refresh_token) {
            beginSignIn()
            // No await before setSession: SIGNED_IN has to fire while the app is
            // still on /login, which is what makes main.ts redirect.
            const { error } = await supabase.auth.setSession({ access_token, refresh_token })
            if (error) throw error
            console.log('🔐 [DeepLink] OAuth session restored.')
            endSignIn()
        } else if (code && state) {
            beginSignIn()
            const redirectPath = await completeLineLogin(code, state, { native: true })
            console.log('🔐 [DeepLink] LINE session restored.')
            await router.isReady()
            holdSignInUntil(router.push(redirectPath))
            endSignIn()
        } else {
            const error = query.get('error') ?? hash.get('error')
            const errorCode = query.get('error_code') ?? hash.get('error_code')
            // access_denied with no error code means the user backed out: say nothing.
            if (error && (error.toLowerCase() !== 'access_denied' || errorCode)) {
                await reportSignInFailure(errorCode ?? error)
            } else if (error) {
                failSignIn()
            }
        }
    } catch (err) {
        await reportSignInFailure(err)
    }
}
