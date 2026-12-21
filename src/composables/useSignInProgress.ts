import { readonly, ref } from 'vue'

// One shared "Signing you in…" state, shown by SignInOverlay. It starts when a sign-in
// provider hands control back to the app and ends once the app has navigated on.
// It is not turned on while the provider's own sheet or browser is open, so closing
// that sheet can never leave the screen stuck.

/** Safety net: a request that never settles must not lock the app behind the overlay. */
export const SIGN_IN_TIMEOUT_MS = 20000

const signingIn = ref(false)
let pendingNavigations = 0
let attempt = 0
let timeout: ReturnType<typeof setTimeout> | undefined

function stop() {
    attempt++
    pendingNavigations = 0
    clearTimeout(timeout)
    signingIn.value = false
}

export function beginSignIn() {
    stop()
    signingIn.value = true
    timeout = setTimeout(stop, SIGN_IN_TIMEOUT_MS)
}

/** Keep the overlay up until this navigation settles. Does nothing outside a sign-in. */
export function holdSignInUntil(navigation: Promise<unknown>) {
    if (!signingIn.value) return
    const current = attempt
    pendingNavigations++
    const done = () => {
        if (current === attempt && --pendingNavigations === 0) stop()
    }
    navigation.then(done, done)
}

/** Keep the overlay up across several steps, until the returned function is called. */
export function holdSignIn(): () => void {
    let release!: () => void
    holdSignInUntil(new Promise<void>(resolve => { release = resolve }))
    return release
}

/** The sign-in call succeeded. A navigation still being held keeps the overlay up. */
export function endSignIn() {
    if (pendingNavigations === 0) stop()
}

/** Error or cancel: hide at once. */
export function failSignIn() {
    stop()
}

export function useSignInProgress() {
    return { signingIn: readonly(signingIn) }
}
