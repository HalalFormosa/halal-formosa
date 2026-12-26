/**
 * Country names in the app language, for analytics screens that only have an ISO code.
 * App locale "zh" is Traditional Chinese, but Intl treats a bare "zh" as Simplified,
 * so it is mapped to zh-TW (Taiwan reads 台灣, not 台湾).
 */
const INTL_LOCALE: Record<string, string> = { zh: 'zh-TW', 'zh-CN': 'zh-CN', 'ms-bn': 'ms-BN' }

const cache = new Map<string, Intl.DisplayNames | null>()

function names(locale: string): Intl.DisplayNames | null {
    const tag = INTL_LOCALE[locale] ?? locale
    if (!cache.has(tag)) {
        try { cache.set(tag, new Intl.DisplayNames([tag, 'en'], { type: 'region' })) } catch { cache.set(tag, null) }
    }
    return cache.get(tag) ?? null
}

/** "TW" -> "Taiwan" (en) / "台灣" (zh). Falls back to the code when it is unknown. */
export function countryName(code: string, locale = 'en'): string {
    const c = (code ?? '').trim().toUpperCase()
    if (!/^[A-Z]{2}$/.test(c)) return code
    try { return names(locale)?.of(c) ?? c } catch { return c }
}
