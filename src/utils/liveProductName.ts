import type { LiveTextFrame } from '@/plugins/liveText'

/**
 * Reads the product name straight off the label, the way the photo flow does
 * (useOcrPipeline.extractProductName), but per live frame and without any network call.
 * Taiwanese labels print it as "品名：…" or just "名：…" (the 品 is often read as a
 * separate fragment), English ones as "Product name: …".
 */

const NAME_LINE = new RegExp(
    '^\\W{0,2}(?:' +
        '(?:商品名稱|商品名|品名|名稱|名)\\s*[:：]\\s*' +
        '|(?:product\\s*name|item\\s*name|name)\\s*[:：]\\s*' +
    ')(.+)$',
    'i',
)

const MAX_NAME_LENGTH = 40

function cleanName(raw: string): string {
    return raw
        .replace(/[™®©*]+/g, '')
        .replace(/^[\s:：\-·.、,，]+|[\s:：\-·.、,，]+$/g, '')
        .replace(/\s+/g, ' ')
        .slice(0, MAX_NAME_LENGTH)
        .trim()
}

/**
 * Many Taiwanese labels have no "品名:" line at all: the name is simply the line printed right above the
 * ingredients ("成分:" / "原料:" / "Ingredients:"), e.g. "JLINxPASSION24 果力水 - 補給飲" over "成 分:水、…".
 */
const INGREDIENT_HEADER = /^\W{0,2}(?:成\s*分|原\s*料|配\s*料|ingredients?)\s*[:：]/i
// Lines that sit near the header but are never the name: company, address, dates, contacts, quantities.
const NOT_A_NAME = /(?:地\s*址|電\s*話|出\s*品|製\s*造|廠商|有效|保存|原產|產地|內容|淨重|净重|容量|統一編號|客服|www\.|https?:|@|\.com|\d{5,}|^\W*$)/i

function usableNameAbove(raw: string): string {
    const text = raw.trim()
    if (!text || INGREDIENT_HEADER.test(text) || NOT_A_NAME.test(text)) return ''
    const name = cleanName(text)
    // Needs real letters or characters, and not a lone brand fragment.
    return name.length >= 2 && /[\u4e00-\u9fffA-Za-z]/.test(name) ? name : ''
}

/** Plain-text version: the line directly above the ingredients header. */
export function nameAboveIngredientsText(text: string): string {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
    const i = lines.findIndex(l => INGREDIENT_HEADER.test(l))
    return i > 0 ? usableNameAbove(lines[i - 1]) : ''
}

/** Frame version: uses where the lines are, since OCR blocks do not come in reading order. */
export function nameAboveIngredients(frame: LiveTextFrame): string {
    const lines = frame.blocks.flatMap(b => b.lines).filter(l => l.box)
    const header = lines.find(l => INGREDIENT_HEADER.test(l.text.trim()))
    if (!header) return ''
    const top = header.box.y
    const above = lines
        .filter(l => l !== header && l.box.y + l.box.height <= top + header.box.height * 0.5)
        .sort((a, b) => (b.box.y + b.box.height) - (a.box.y + a.box.height))[0]
    if (!above) return ''
    // Too far up means something else sits between the name and the header.
    if (top - (above.box.y + above.box.height) > header.box.height * 2.5) return ''
    return usableNameAbove(above.text)
}

/** The product name printed in this frame, or '' when no name line is in view. */
export function extractLiveProductName(frame: LiveTextFrame): string {
    for (const block of frame.blocks) {
        for (const line of block.lines) {
            const m = NAME_LINE.exec(line.text.trim())
            if (!m) continue
            const name = cleanName(m[1])
            if (name.length >= 2) return name
        }
    }
    return nameAboveIngredients(frame)
}

function bigrams(s: string): Set<string> {
    const out = new Set<string>()
    for (let i = 0; i < s.length - 1; i++) out.add(s.slice(i, i + 2))
    return out
}

/** Dice coefficient over character bigrams: 1 = identical, 0 = nothing in common. */
export function nameSimilarity(a: string, b: string): number {
    if (a === b) return 1
    const A = bigrams(a)
    const B = bigrams(b)
    if (!A.size || !B.size) return 0
    let shared = 0
    for (const g of A) if (B.has(g)) shared++
    return (2 * shared) / (A.size + B.size)
}

export interface LiveProductNameOptions {
    /** How long a reading counts after it was seen. */
    ttlMs?: number
    /** Similar readings needed before a name is shown. */
    minVotes?: number
    /** Two readings this similar are treated as the same name misread differently. */
    similarity?: number
}

/**
 * OCR reads the same name slightly differently each frame ("咔辣姆久" / "咔辣好久").
 * This groups similar readings and shows the most common spelling in the biggest
 * group, so the name settles instead of flickering, and goes away after the camera
 * moves to another product.
 */
export class LiveProductNameTracker {
    private readings: { name: string; at: number }[] = []
    private readonly ttlMs: number
    private readonly minVotes: number
    private readonly similarity: number

    constructor(options: LiveProductNameOptions = {}) {
        this.ttlMs = options.ttlMs ?? 3000
        this.minVotes = options.minVotes ?? 2
        this.similarity = options.similarity ?? 0.6
    }

    update(name: string, now: number) {
        if (name) this.readings.push({ name, at: now })
        this.prune(now)
    }

    current(now: number): string {
        this.prune(now)

        const groups: { names: string[]; last: number }[] = []
        for (const r of this.readings) {
            const group = groups.find(g => nameSimilarity(g.names[0], r.name) >= this.similarity)
            if (group) {
                group.names.push(r.name)
                group.last = r.at
            } else {
                groups.push({ names: [r.name], last: r.at })
            }
        }

        const best = groups
            .filter(g => g.names.length >= this.minVotes)
            .sort((a, b) => b.names.length - a.names.length || b.last - a.last)[0]
        if (!best) return ''

        const counts = new Map<string, number>()
        for (const n of best.names) counts.set(n, (counts.get(n) ?? 0) + 1)
        // Most frequent spelling; ties go to the one seen most recently.
        return [...counts.entries()].sort(
            (a, b) => b[1] - a[1] || best.names.lastIndexOf(b[0]) - best.names.lastIndexOf(a[0]),
        )[0][0]
    }

    reset() {
        this.readings = []
    }

    private prune(now: number) {
        this.readings = this.readings.filter(r => now - r.at <= this.ttlMs)
    }
}
