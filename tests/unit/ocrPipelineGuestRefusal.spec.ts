import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'

const state = vi.hoisted(() => ({ invoke: vi.fn(), log: vi.fn() }))
vi.mock('@/plugins/supabaseClient', () => ({
    supabase: {},
    invokeFunction: (name: string, opts: unknown) => state.invoke(name, opts),
}))
vi.mock('@/utils/deviceIdHeader', () => ({ deviceIdHeaders: async () => ({}) }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: state.log } }))

import useOcrPipeline from '@/composables/useOcrPipeline'
import { isGuestScanRefusedError } from '@/utils/guestScanRefusal'

const refusal = (status: number, body: unknown) => ({
    data: null,
    error: { name: 'FunctionsHttpError', context: new Response(JSON.stringify(body), { status }) },
})

function makePipeline() {
    const setError = vi.fn()
    const p = useOcrPipeline({
        allHighlights: ref([]),
        blacklistPatterns: ref([]),
        incrementUsageCount: () => 0,
        fetchHighlightsWithCache: async () => null,
        setError,
        t: (k: string) => k,
    })
    return { p, setError }
}

// jsdom never loads images; resolve dimensions straight away.
class FakeImage {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    naturalWidth = 10
    naturalHeight = 10
    set src(_v: string) { setTimeout(() => this.onload?.(), 0) }
}

beforeEach(() => {
    state.invoke.mockReset()
    state.log.mockReset()
    vi.stubGlobal('Image', FakeImage)
    if (!URL.createObjectURL) (URL as any).createObjectURL = () => 'blob:x'
    if (!URL.revokeObjectURL) (URL as any).revokeObjectURL = () => {}
})

describe('google-translate refusal for a guest', () => {
    it('returns no translation (so the caller falls back) without throwing or retrying, and logs it', async () => {
        state.invoke.mockResolvedValue(refusal(429, { error: 'guest_scan_limit', reason: 'attempts' }))
        const { p, setError } = makePipeline()
        await expect(p.translateToEnglish('糖')).resolves.toBeNull()
        expect(state.invoke).toHaveBeenCalledTimes(1)
        expect(setError).not.toHaveBeenCalled()
        expect(state.log).toHaveBeenCalledWith('guest_scan_blocked', { reason: 'attempts', stage: 'translate' })
    })

    it('treats a 503 the same way', async () => {
        state.invoke.mockResolvedValue(refusal(503, { error: 'guest_scan_unavailable' }))
        const { p } = makePipeline()
        await expect(p.translateToEnglish('糖')).resolves.toBeNull()
        expect(state.log).toHaveBeenCalledWith('guest_scan_blocked', { reason: 'unavailable', stage: 'translate' })
    })

    it('keeps the OCR text when the fallback translation is refused', async () => {
        state.invoke.mockImplementation(async (name: string) =>
            name === 'google-ocr'
                ? { data: { text: '成分: 糖', translatedText: '', words: [] }, error: null }
                : refusal(429, { error: 'guest_scan_limit', reason: 'attempts' }))
        const { p } = makePipeline()
        const out = await p.extractTextFromImage(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
        expect(out.text).toBe('成分: 糖')
        expect(out.translatedText).toBe('')
    })
})

describe('google-ocr refusal for a guest', () => {
    it('throws GuestScanRefusedError without retry or setError', async () => {
        state.invoke.mockResolvedValue(refusal(429, { error: 'guest_scan_limit', reason: 'used' }))
        const { p, setError } = makePipeline()
        const err = await p.extractTextFromImage(new File(['x'], 'a.jpg', { type: 'image/jpeg' })).catch((e: unknown) => e)
        expect(isGuestScanRefusedError(err)).toBe(true)
        expect(state.invoke).toHaveBeenCalledTimes(1)
        expect(setError).not.toHaveBeenCalled()
    })
})
