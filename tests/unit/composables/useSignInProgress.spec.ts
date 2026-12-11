import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
    useSignInProgress,
    beginSignIn,
    endSignIn,
    failSignIn,
    holdSignInUntil,
    SIGN_IN_TIMEOUT_MS,
} from '@/composables/useSignInProgress'

function deferred() {
    let resolve!: () => void
    let reject!: (e: unknown) => void
    const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej })
    return { promise, resolve, reject }
}
const flush = () => new Promise(resolve => setTimeout(resolve))

describe('useSignInProgress', () => {
    const { signingIn } = useSignInProgress()

    beforeEach(() => failSignIn())
    afterEach(() => vi.useRealTimers())

    it('is on between begin and end', () => {
        beginSignIn()
        expect(signingIn.value).toBe(true)
        endSignIn()
        expect(signingIn.value).toBe(false)
    })

    it('stays on until every navigation it was told about has finished', async () => {
        const first = deferred()
        const second = deferred()
        beginSignIn()
        holdSignInUntil(first.promise)
        holdSignInUntil(second.promise)
        endSignIn()
        first.resolve()
        await flush()
        expect(signingIn.value).toBe(true)
        second.resolve()
        await flush()
        expect(signingIn.value).toBe(false)
    })

    it('turns off when the navigation fails', async () => {
        const nav = deferred()
        beginSignIn()
        holdSignInUntil(nav.promise)
        nav.reject(new Error('chunk failed'))
        await flush()
        expect(signingIn.value).toBe(false)
    })

    it('turns off at once on error or cancel, and a late navigation does not touch the next attempt', async () => {
        const stale = deferred()
        beginSignIn()
        holdSignInUntil(stale.promise)
        failSignIn()
        expect(signingIn.value).toBe(false)

        beginSignIn()
        stale.resolve()
        await flush()
        expect(signingIn.value).toBe(true)
    })

    it('ignores navigations when no sign-in is running', () => {
        holdSignInUntil(deferred().promise)
        expect(signingIn.value).toBe(false)
    })

    it('never stays on forever', () => {
        vi.useFakeTimers()
        beginSignIn()
        vi.advanceTimersByTime(SIGN_IN_TIMEOUT_MS)
        expect(signingIn.value).toBe(false)
    })
})
