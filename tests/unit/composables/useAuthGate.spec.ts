import { describe, it, expect, vi } from 'vitest'

vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: {} } }))

import { digitsOnly, arrivedAllAtOnce, passwordChecks } from '@/composables/useAuthGate'

describe('email code input', () => {
    it('keeps only digits from pasted text', () => {
        expect(digitsOnly('482 913')).toBe('482913')
        expect(digitsOnly('Code: 482913')).toBe('482913')
        expect(digitsOnly(' 482-913\n')).toBe('482913')
        expect(digitsOnly('12345678901234')).toBe('1234567890')
    })

    it('verifies on its own when the whole code arrives at once (paste or keyboard suggestion)', () => {
        expect(arrivedAllAtOnce('', '482913')).toBe(true)
        expect(arrivedAllAtOnce('48', '482913')).toBe(true)
        expect(arrivedAllAtOnce('', '48291374')).toBe(true)
    })

    it('waits for the button while typing digit by digit or with a short paste', () => {
        expect(arrivedAllAtOnce('48291', '482913')).toBe(false)
        expect(arrivedAllAtOnce('', '4829')).toBe(false)
        expect(arrivedAllAtOnce('482913', '482913')).toBe(false)
    })
})

describe('passwordChecks', () => {
    it('flags short and common passwords', () => {
        expect(passwordChecks('12345')).toEqual({ longEnough: false, notCommon: false })
        expect(passwordChecks('password')).toMatchObject({ longEnough: true, notCommon: false })
        expect(passwordChecks('boba-mochi-77')).toEqual({ longEnough: true, notCommon: true })
    })
})
