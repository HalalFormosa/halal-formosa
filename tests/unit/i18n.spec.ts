import { describe, it, expect, beforeEach, vi } from 'vitest'

// Fresh module per test: i18n.ts reads the saved language when it loads.
async function load(saved?: string) {
    vi.resetModules()
    localStorage.clear()
    if (saved) localStorage.setItem('lang', saved)
    return import('@/i18n')
}

describe('i18n lazy locales', () => {
    beforeEach(() => {
        document.documentElement.dir = 'ltr'
    })

    it('starts in English with only English loaded', async () => {
        const { i18n, initialLocaleReady } = await load()
        await initialLocaleReady
        expect(i18n.global.locale.value).toBe('en')
        expect(i18n.global.availableLocales).toEqual(['en'])
        expect(i18n.global.t('home.prayerTimes')).toBe('Prayer Times')
    })

    it('loads the saved language before it is ready', async () => {
        const { i18n, initialLocaleReady } = await load('id')
        await initialLocaleReady
        expect(i18n.global.locale.value).toBe('id')
        expect(i18n.global.t('home.prayerTimes')).toBe('Waktu Shalat')
    })

    it('switches language, saves it and sets the text direction', async () => {
        const { i18n, setAppLocale } = await load()
        await setAppLocale('ar')
        expect(i18n.global.locale.value).toBe('ar')
        expect(localStorage.getItem('lang')).toBe('ar')
        expect(document.documentElement.dir).toBe('rtl')
        expect(i18n.global.t('home.prayerTimes')).toBe('أوقات الصلاة')

        await setAppLocale('zh')
        expect(document.documentElement.dir).toBe('ltr')
        expect(i18n.global.t('home.prayerTimes')).toBe('禮拜時間')
    })

    it('can load every language file in src/locales', async () => {
        const { i18n, loadLocaleMessages } = await load()
        const codes = Object.keys(import.meta.glob('@/locales/*.json')).map((p) => p.replace(/^.*\/(.+)\.json$/, '$1'))
        expect(codes.length).toBeGreaterThanOrEqual(16)
        for (const code of codes) await loadLocaleMessages(code)
        expect([...i18n.global.availableLocales].sort()).toEqual([...codes].sort())
        for (const code of codes) expect(i18n.global.t('home.prayerTimes', {}, { locale: code })).not.toBe('home.prayerTimes')
    }, 30000) // loads all 16 files; the default 5 s is too tight on a slow CI runner

    it('keeps the last language asked for when switches overlap', async () => {
        const { i18n, setAppLocale } = await load()
        const first = setAppLocale('ja')
        const second = setAppLocale('ko')
        await Promise.all([first, second])
        expect(i18n.global.locale.value).toBe('ko')
        expect(localStorage.getItem('lang')).toBe('ko')
    })

    it('starts with the first screen\'s text and adds the rest on request', async () => {
        const { i18n, initialLocaleReady, loadLaterMessages } = await load('id')
        await initialLocaleReady
        expect(i18n.global.te('admin.dauTooltip', 'id')).toBe(false)
        expect(i18n.global.te('admin.dauTooltip', 'en')).toBe(false)

        await Promise.all([loadLaterMessages(), loadLaterMessages()])
        expect(i18n.global.te('admin.dauTooltip', 'id')).toBe(true)
        expect(i18n.global.te('admin.dauTooltip', 'en')).toBe(true)
        expect(i18n.global.t('home.prayerTimes')).toBe('Waktu Shalat')
    })

    it('loads a language complete when it is chosen after the rest was requested', async () => {
        const { i18n, setAppLocale, loadLaterMessages } = await load()
        await loadLaterMessages()
        await setAppLocale('zh')
        expect(i18n.global.te('admin.dauTooltip', 'zh')).toBe(true)
        expect(i18n.global.t('home.prayerTimes')).toBe('禮拜時間')
    })

    it('falls back to English for keys a language lacks and for unknown codes', async () => {
        const { i18n, setAppLocale, loadLaterMessages } = await load()
        await loadLaterMessages()
        await setAppLocale('ar')
        // Arabic has no business.claim.limit.branchCount
        expect(i18n.global.t('business.claim.limit.branchCount', 2)).toBe('2 branches')
        await setAppLocale('xx')
        expect(i18n.global.locale.value).toBe('xx')
        expect(i18n.global.t('home.prayerTimes')).toBe('Prayer Times')
    })

    it('keeps plurals, named placeholders, literals, HTML and t(key, fallback) working', async () => {
        const { i18n, setAppLocale, loadLaterMessages } = await load()
        await setAppLocale('id')
        await loadLaterMessages()
        const t = i18n.global.t
        expect(t('business.claim.limit.branchCount', 1)).toBe('1 cabang')
        expect(t('dailyMissions.bonusPoints', { label: 'Poin' })).toBe('+50 Poin')
        expect(t('home.communityBuzzDesc')).toBe('Lihat apa yang sedang tren di @halalformosa')
        expect(t('admin.dauTooltip')).toContain('<b>DAU</b>')
        expect(t('no.such.key', 'Fallback text')).toBe('Fallback text')
    })
})
