// src/utils/tourPlacement.ts
//
// Where the tour bubble sits relative to the element it points at: below when it fits,
// otherwise above, otherwise on the side with more room. Always at least 8px from the edges.

export interface Box {
    top: number
    left: number
    width: number
    height: number
}

const EDGE = 8

export function placeBubble(
    target: Box,
    viewport: { width: number; height: number },
    bubble: { width: number; height: number },
    gap = 12,
): { top: number; left: number; side: 'above' | 'below' } {
    const roomBelow = viewport.height - (target.top + target.height) - gap
    const roomAbove = target.top - gap
    const fitsBelow = roomBelow >= bubble.height + EDGE
    const fitsAbove = roomAbove >= bubble.height + EDGE
    const side: 'above' | 'below' =
        fitsBelow ? 'below' : fitsAbove ? 'above' : roomBelow >= roomAbove ? 'below' : 'above'

    const top = side === 'below' ? target.top + target.height + gap : target.top - gap - bubble.height

    const centred = target.left + target.width / 2 - bubble.width / 2
    const left = Math.max(EDGE, Math.min(centred, viewport.width - EDGE - bubble.width))

    return { top, left, side }
}
