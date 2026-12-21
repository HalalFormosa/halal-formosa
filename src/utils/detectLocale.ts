// Pick the app language from the phone's language list when the user has not
// chosen one yet. Simplified Chinese maps to Traditional (zh) because zh-CN is
// not fully translated yet.
const SUPPORTED = ['en', 'zh', 'zh-CN', 'id', 'ms', 'ms-bn', 'ar', 'bn', 'hi', 'ja', 'ko', 'th', 'tl', 'tr', 'ur', 'vi']

export function matchPhoneLocale(tag: string): string | null {
    const t = tag.toLowerCase().replace('_', '-')
    const base = t.split('-')[0]
    if (base === 'zh') return 'zh'
    if (base === 'in' || base === 'id') return 'id'
    if (base === 'fil' || base === 'tl') return 'tl'
    if (base === 'ms') return t.endsWith('-bn') ? 'ms-bn' : 'ms'
    return SUPPORTED.includes(base) ? base : null
}

export function detectPhoneLocale(languages: readonly string[] | undefined): string {
    for (const tag of languages ?? []) {
        const hit = matchPhoneLocale(tag)
        if (hit) return hit
    }
    return 'en'
}
