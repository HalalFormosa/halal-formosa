import { describe, it, expect } from 'vitest'
import { placeBubble } from './tourPlacement'

const viewport = { width: 400, height: 800 }
const bubble = { width: 280, height: 120 }

describe('placeBubble', () => {
    it('goes below when there is room', () => {
        const r = placeBubble({ top: 100, left: 60, width: 280, height: 80 }, viewport, bubble)
        expect(r.side).toBe('below')
        expect(r.top).toBe(100 + 80 + 12)
    })

    it('goes above when the target is near the bottom', () => {
        const r = placeBubble({ top: 700, left: 60, width: 280, height: 60 }, viewport, bubble)
        expect(r.side).toBe('above')
        expect(r.top).toBe(700 - 12 - 120)
    })

    it('centres on the target', () => {
        const r = placeBubble({ top: 100, left: 60, width: 280, height: 80 }, viewport, { width: 200, height: 100 })
        expect(r.left).toBe(60 + 140 - 100)
    })

    it('clamps to the left edge', () => {
        const r = placeBubble({ top: 100, left: 0, width: 40, height: 40 }, viewport, bubble)
        expect(r.left).toBe(8)
    })

    it('clamps to the right edge', () => {
        const r = placeBubble({ top: 100, left: 360, width: 40, height: 40 }, viewport, bubble)
        expect(r.left + bubble.width).toBe(viewport.width - 8)
    })

    it('picks the side with more room when neither fits', () => {
        const tall = { top: 300, left: 60, width: 280, height: 100 }
        const small = { width: 280, height: 700 }
        const r = placeBubble(tall, { width: 400, height: 800 }, small)
        // 288 above, 388 below, so below has more room
        expect(r.side).toBe('below')
    })
})
