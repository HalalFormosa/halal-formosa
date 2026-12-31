// Names and pictures for unknown barcodes, from the public Open Food Facts database (admin page only).
// Same rules as the admin console's lib/openFoodFacts.ts: change both together.

/** What Open Food Facts says about one barcode. `name` is null when it has no entry, or an entry without a name. */
export interface BarcodeLookup {
    barcode: string
    name: string | null
    brand: string | null
    quantity: string | null
}

/** Larger requests are often refused with a 503. Their limit is 10 searches a minute. */
export const LOOKUP_BATCH = 25
const RETRY_WAITS_MS = [3000, 6000, 12_000]
const TIMEOUT_MS = 20_000
const ENDPOINT = 'https://world.openfoodfacts.org/api/v2/search'

interface Product {
    code: string
    product_name?: string | null
    product_name_en?: string | null
    product_name_zh?: string | null
    brands?: string | null
    quantity?: string | null
    image_front_url?: string | null
}

const clean = (value: unknown, max: number): string | null =>
    typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) || null : null

/** They pad 12-digit codes to 13 with a zero, so codes are compared without leading zeros. */
const codeKey = (code: string) => code.replace(/^0+/, '')

/** 13-digit codes starting with 2 are printed by the shop itself, so the same code is a different product elsewhere. */
export const isShopCode = (barcode: string) => /^2\d{12}$/.test(barcode)

/** English first, then Chinese, unless one already contains the other. */
export function lookupName(product: Pick<Product, 'product_name' | 'product_name_en' | 'product_name_zh'>): string | null {
    const en = clean(product.product_name_en, 200)
    const zh = clean(product.product_name_zh, 200)
    if (en && zh) {
        if (zh.toLowerCase().includes(en.toLowerCase())) return zh
        if (en.toLowerCase().includes(zh.toLowerCase())) return en
        return clean(`${en} ${zh}`, 200)
    }
    return en ?? zh ?? clean(product.product_name, 200)
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function search(barcodes: string[], fields: string): Promise<Product[]> {
    const params = new URLSearchParams({ code: barcodes.join(','), fields, page_size: String(LOOKUP_BATCH * 2) })
    for (let attempt = 0; ; attempt++) {
        let response: Response | null = null
        try {
            response = await fetch(`${ENDPOINT}?${params}`, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) })
        } catch {
            // Network failure or no answer in time: retried below like a busy server.
        }
        if (response?.ok) {
            const body = await response.json()
            if (!Array.isArray(body?.products)) throw new Error('Unexpected answer from Open Food Facts')
            return body.products.filter((p: Product) => typeof p?.code === 'string')
        }
        const retryable = !response || response.status === 429 || response.status >= 500
        const delay = RETRY_WAITS_MS[attempt]
        if (!retryable || delay === undefined) throw new Error('Open Food Facts is not answering')
        await wait(delay + Math.random() * 1000)
    }
}

/** Looks up at most `LOOKUP_BATCH` barcodes. Every barcode gets a result, so "not found" can be saved too. */
export async function lookUpBarcodes(barcodes: string[]): Promise<BarcodeLookup[]> {
    const wanted = barcodes.filter((b) => !isShopCode(b))
    const products = wanted.length ? await search(wanted, 'code,product_name,product_name_en,product_name_zh,brands,quantity') : []
    const byCode = new Map(products.map((p) => [codeKey(p.code), p]))
    return barcodes.map((barcode) => {
        const product = isShopCode(barcode) ? undefined : byCode.get(codeKey(barcode))
        return {
            barcode,
            name: product ? lookupName(product) : null,
            brand: clean(product?.brands, 120),
            quantity: clean(product?.quantity, 60),
        }
    })
}

/** Front-of-pack photo links by barcode, for at most `LOOKUP_BATCH` barcodes. Those without a photo are left out. */
export async function lookUpPictures(barcodes: string[]): Promise<Record<string, string>> {
    const byCode = new Map((await search(barcodes, 'code,image_front_url')).map((p) => [codeKey(p.code), p.image_front_url]))
    const pictures: Record<string, string> = {}
    for (const barcode of barcodes) {
        const url = byCode.get(codeKey(barcode))
        if (url?.startsWith('https://images.openfoodfacts.org/')) pictures[barcode] = url
    }
    return pictures
}
