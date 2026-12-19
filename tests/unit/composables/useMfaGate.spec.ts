import { describe, it, expect, vi, beforeEach } from 'vitest'

const getLevel = vi.fn()
const listFactors = vi.fn()
const challengeAndVerify = vi.fn()
const refreshSession = vi.fn()
let emit: (event: string) => void = () => {}
let online = true
let restored: Array<() => void> = []

vi.mock('@/plugins/supabaseClient', () => ({
    supabase: {
        auth: {
            onAuthStateChange: (cb: (event: string) => void) => { emit = cb },
            refreshSession: () => refreshSession(),
            mfa: {
                getAuthenticatorAssuranceLevel: () => getLevel(),
                listFactors: () => listFactors(),
                challengeAndVerify: (a: unknown) => challengeAndVerify(a),
            },
        },
    },
}))
vi.mock('@/utils/connectivity', () => ({
    isDeviceOnline: () => online,
    onConnectivityRestored: (cb: () => void) => { restored.push(cb) },
}))

const level = (currentLevel: string | null, nextLevel: string | null) =>
    ({ data: { currentLevel, nextLevel, currentAuthenticationMethods: [] }, error: null })
const tick = () => new Promise(resolve => setTimeout(resolve, 5))

async function setup() {
    vi.resetModules()
    const gate = await import('@/composables/useMfaGate')
    gate.startMfaGate()
    return { ...gate, mfaRequired: gate.useMfaGate().mfaRequired }
}

describe('useMfaGate', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        online = true
        restored = []
        listFactors.mockResolvedValue({ data: { totp: [{ id: 'f1' }], all: [] }, error: null })
    })

    it.each(['SIGNED_IN', 'INITIAL_SESSION', 'TOKEN_REFRESHED'])('asks an account with a factor for its code on %s', async (event) => {
        getLevel.mockResolvedValue(level('aal1', 'aal2'))
        const { mfaRequired } = await setup()
        emit(event)
        await tick()
        expect(mfaRequired.value).toBe(true)
    })

    it.each([['no factor', 'aal1', 'aal1'], ['code already given', 'aal2', 'aal2'], ['signed out', null, null]])('asks nothing: %s', async (_n, current, next) => {
        getLevel.mockResolvedValue(level(current, next))
        const { mfaRequired } = await setup()
        emit('SIGNED_IN')
        await tick()
        expect(mfaRequired.value).toBe(false)
        expect(listFactors).not.toHaveBeenCalled()
    })

    it('opens after a correct code and stays closed on a wrong one', async () => {
        getLevel.mockResolvedValue(level('aal1', 'aal2'))
        const { mfaRequired, verifyMfaCode } = await setup()
        emit('SIGNED_IN')
        await tick()
        challengeAndVerify.mockResolvedValueOnce({ error: { code: 'mfa_verification_failed' } })
        expect(await verifyMfaCode('000000')).toBe('invalid')
        expect(mfaRequired.value).toBe(true)
        challengeAndVerify.mockResolvedValueOnce({ error: { code: 'unexpected_failure' } })
        expect(await verifyMfaCode('000000')).toBe('error')
        expect(mfaRequired.value).toBe(true)
        challengeAndVerify.mockResolvedValueOnce({ error: null })
        expect(await verifyMfaCode('123456')).toBe('ok')
        expect(challengeAndVerify).toHaveBeenLastCalledWith({ factorId: 'f1', code: '123456' })
        expect(mfaRequired.value).toBe(false)
    })

    it('waits for the connection when offline, then asks', async () => {
        getLevel.mockResolvedValue(level('aal1', 'aal2'))
        online = false
        const { mfaRequired } = await setup()
        emit('INITIAL_SESSION')
        emit('SIGNED_IN')
        await tick()
        expect(mfaRequired.value).toBe(false)
        expect(restored).toHaveLength(1)
        online = true
        restored[0]()
        await tick()
        expect(mfaRequired.value).toBe(true)
    })

    it('closes and reports false to a waiting caller on sign-out', async () => {
        getLevel.mockResolvedValue(level('aal1', 'aal2'))
        const { mfaRequired, ensureMfa } = await setup()
        const waiting = ensureMfa()
        await tick()
        expect(mfaRequired.value).toBe(true)
        emit('SIGNED_OUT')
        expect(await waiting).toBe(false)
        expect(mfaRequired.value).toBe(false)
    })

    it('lets an account through when its factor was removed elsewhere', async () => {
        listFactors.mockResolvedValue({ data: { totp: [], all: [] }, error: null })
        refreshSession.mockResolvedValue({ error: null })
        const { verifyMfaCode } = await setup()
        expect(await verifyMfaCode('123456')).toBe('ok')
        expect(challengeAndVerify).not.toHaveBeenCalled()
    })
})
