import { createI18n } from 'vue-i18n'
import en from 'virtual:locale/en.launch.json'
import { launchLoaders, laterLoaders } from 'virtual:locale/loaders'
import { detectPhoneLocale } from '@/utils/detectLocale'

// Each src/locales/<code>.json is split in two at build time (see
// scripts/vite-plugin-split-locales.ts): what the first screen can show, and the
// rest (admin, business, marketplace, settings...).
//  - Launch part: English (the fallback) is in the startup bundle. Every other
//    language is its own chunk: the saved one is loaded before the app mounts
//    (see `initialLocaleReady` and main.ts), others when the user switches.
//  - Later part: loaded by `loadLaterMessages`, just after Home is on screen or
//    before the first other page opens, whichever comes first.
// The chunks ship inside the app, so every language still works offline.
type Messages = typeof import('@/locales/en.json')

const RTL_LOCALES = ['ar', 'ur']

export const i18n = createI18n({
    legacy: false,
    locale: 'en',
    fallbackLocale: 'en',
    // Keyed by string: the other languages are added at runtime by loadLocaleMessages.
    messages: { en } as unknown as Record<string, Messages>,
})

const loaded = new Set<string>(['en'])
const laterLoaded = new Set<string>()
let laterWanted = false

// The two parts never share a top-level key, so adding one to the other is a plain spread.
function addMessages(code: string, messages: Record<string, unknown>): void {
    // Cast: the schema is English's, other languages may lack keys (they fall back).
    i18n.global.setLocaleMessage(code, { ...i18n.global.getLocaleMessage(code), ...messages } as Messages)
}

async function loadLaterPart(code: string): Promise<void> {
    if (laterLoaded.has(code) || !laterLoaders[code]) return
    const mod = await laterLoaders[code]()
    if (laterLoaded.has(code)) return
    addMessages(code, mod.default)
    laterLoaded.add(code)
}

/** Load a language's messages (no-op for one already loaded, or for an unknown code). */
export async function loadLocaleMessages(code: string): Promise<void> {
    if (!loaded.has(code)) {
        const loader = launchLoaders[code]
        if (!loader) return
        const mod = await loader()
        if (!loaded.has(code)) {
            addMessages(code, mod.default)
            loaded.add(code)
        }
    }
    if (laterWanted) await loadLaterPart(code)
}

/**
 * Load the messages the first screen does not need, for every language in use.
 * Languages loaded from now on come complete. Never rejects: if a file cannot be
 * loaded, the next page opened tries again.
 */
export async function loadLaterMessages(): Promise<void> {
    laterWanted = true
    try {
        await Promise.all([...loaded].map(loadLaterPart))
    } catch (err) {
        console.warn('[i18n] could not load the rest of the messages', err)
    }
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
