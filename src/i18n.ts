import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import { detectPhoneLocale } from '@/utils/detectLocale'

// Only English (the fallback) is in the startup bundle. Every other language is
// its own chunk, loaded with a dynamic import when it is needed: the saved one
// before the app mounts (see `initialLocaleReady` and main.ts), others when the
// user switches. The chunks ship inside the app, so every language still works
// offline.
const loaders = import.meta.glob<{ default: Record<string, unknown> }>([
    './locales/*.json',
    '!./locales/en.json',
])

const RTL_LOCALES = ['ar', 'ur']

export const i18n = createI18n({
    legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
    // Keyed by string: the other languages are added at runtime by loadLocaleMessages.
    messages: { en } as Record<string, typeof en>,
})

const loaded = new Set<string>(['en'])

/** Load a language's messages (no-op for English, for one already loaded, or for an unknown code). */
export async function loadLocaleMessages(code: string): Promise<void> {
    if (loaded.has(code)) return
    const loader = loaders[`./locales/${code}.json`]
    if (!loader) return
    const mod = await loader()
    // Cast: the schema of the startup bundle is English's, other languages may lack keys (they fall back).
    i18n.global.setLocaleMessage(code, mod.default as typeof en)
    loaded.add(code)
}

let latestRequest = 0

/**
 * Switch the app language: loads its messages first, so the screen never flashes
 * English, then sets the locale, remembers it and sets the text direction.
 * If several switches overlap, the last one asked for wins.
 */
export async function setAppLocale(code: string, persist = true): Promise<void> {
    const request = ++latestRequest
    try {
        await loadLocaleMessages(code)
    } catch (err) {
        console.warn(`[i18n] could not load "${code}", keeping the current language`, err)
        return
    }
    if (request !== latestRequest) return
    i18n.global.locale.value = code
    if (persist) {
        try {
            localStorage.setItem('lang', code)
        } catch {
            // storage unavailable: the choice lasts until the app closes
        }
    }
    document.documentElement.dir = RTL_LOCALES.includes(code) ? 'rtl' : 'ltr'
}

/** The user's saved language, else the phone's language (not saved, so it keeps following the phone), else English. */
export function savedLocale(): string {
    try {
        const saved = localStorage.getItem('lang')
        if (saved) return saved
    } catch {
        // storage unavailable: fall through to the phone language
    }
    return detectPhoneLocale(typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [])
}

// Start loading the saved language as soon as this module runs (during the main
// chunk's evaluation); main.ts waits for it before mounting the app.
export const initialLocaleReady: Promise<void> = savedLocale() === 'en'
    ? Promise.resolve()
    : setAppLocale(savedLocale(), false)
