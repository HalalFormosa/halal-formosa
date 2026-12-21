import { readonly, ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import { isDeviceOnline, onConnectivityRestored } from '@/utils/connectivity'

/**
 * Second sign-in step for accounts that have a TOTP factor (admins enrol it in the admin console).
 * Every way of signing in ends in an auth event, and so does restoring a saved session on app
 * start, so listening here covers email, Google, Apple, LINE and an already signed-in phone.
 * MfaGateModal covers the app while `mfaRequired` is true; the redirect has already happened
 * underneath, so a correct code simply reveals the page the user was going to.
 *
 * Accounts without a factor are unaffected: the level is read from the saved session, with no
 * extra request.
 *
 * Why it matters beyond the code itself: when a code is verified anywhere, Supabase deletes all
 * of that user's sessions still at aal1, so a phone left at aal1 was signed out by every admin
 * console login.
 */
const mfaRequired = ref(false)
let started = false
let waitingForConnection = false
let waiters: Array<(verified: boolean) => void> = []

function settle(verified: boolean) {
    mfaRequired.value = false
    const pending = waiters
    waiters = []
    pending.forEach(resolve => resolve(verified))
}

/** Re-reads the session's level and opens or closes the code screen to match. */
export async function checkMfa(): Promise<void> {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (error || !data) return
    if (data.currentLevel !== 'aal1' || data.nextLevel !== 'aal2') {
        settle(data.currentLevel !== null)
        return
    }
    // A code can't be checked offline; ask as soon as the connection is back instead of locking
    // the user out of the offline features.
    if (!isDeviceOnline()) {
        if (!waitingForConnection) {
            waitingForConnection = true
            onConnectivityRestored(() => {
                waitingForConnection = false
                runCheck()
            })
        }
        return
    }
    mfaRequired.value = true
}

function runCheck() {
    // Deferred: auth-js holds its lock while notifying, so no supabase call inside the callback.
    setTimeout(() => {
        checkMfa().catch(e => console.warn('[MFA] level check failed', e))
    }, 0)
}

/**
 * For code that signs in again mid-flow and then needs the full level (changing a password).
 * Resolves true once no code is needed, false if the user signed out instead.
 */
export async function ensureMfa(): Promise<boolean> {
    await checkMfa()
    if (!mfaRequired.value) return true
    return new Promise(resolve => { waiters.push(resolve) })
}

export type MfaResult = 'ok' | 'invalid' | 'error'

export async function verifyMfaCode(code: string): Promise<MfaResult> {
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
    if (listError || !factors) return 'error'

    const factor = factors.totp[0]
    if (!factor) {
        // The factor was removed since this session was saved: nothing left to ask for.
        const { error } = await supabase.auth.refreshSession()
        if (error) return 'error'
        settle(true)
        return 'ok'
    }

    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code })
    if (error) return error.code === 'mfa_verification_failed' ? 'invalid' : 'error'
    settle(true)
    return 'ok'
}

/** Starts listening; the first event (INITIAL_SESSION) checks the restored session. */
export function startMfaGate() {
    if (started) return
    started = true
    supabase.auth.onAuthStateChange((event) => {
        if (event === 'SIGNED_OUT') settle(false)
        else runCheck()
    })
}

export function useMfaGate() {
    return { mfaRequired: readonly(mfaRequired) }
}
