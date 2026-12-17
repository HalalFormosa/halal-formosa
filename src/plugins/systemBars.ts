import { Style, StatusBar } from '@capacitor/status-bar'
import { NavigationBar } from '@capgo/capacitor-navigation-bar'
import { Capacitor } from '@capacitor/core'

/**
 * System bar colours follow the page: the bar is painted the page's own colour, with icons that contrast with it.
 * Capacitor's names describe the bar's background: Style.Dark = a dark bar, so WHITE icons; Style.Light = a light bar, so DARK icons.
 * Android 15 and newer ignore the colour and draw the page behind the bar (edge to edge), but Android 14 and older paint it,
 * so a wrong pairing there makes the clock, wifi and battery invisible.
 */
export const BAR_COLORS = { light: '#f7f7f8', dark: '#1e1e1e' } as const

export async function applyStatusBar(isDark: boolean) {
    if (!Capacitor.isNativePlatform()) return
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light })
    await StatusBar.setBackgroundColor({ color: isDark ? BAR_COLORS.dark : BAR_COLORS.light })
}

export async function applyThemeBars(isDark: boolean) {
    if (!Capacitor.isNativePlatform()) return
    try {
        await applyStatusBar(isDark)
        await NavigationBar.setNavigationBarColor({
            color: isDark ? BAR_COLORS.dark : BAR_COLORS.light,
            darkButtons: !isDark,
        })
    } catch (e) {
        console.warn('System bar update failed:', e)
    }
}

/**
 * Legacy init function.
 * Now dynamic updates are handled in useTheme.ts
 */
export async function initSystemBars(isDark: boolean = false) {
    await applyThemeBars(isDark)
}

/**
 * Discover (and Reels) run full screen over dark media: white icons on a transparent (Pro) or black (ad strip on top) status bar.
 * Turning it off puts the normal theme colours back.
 */
export async function setDiscoverStatusBar(on: boolean, transparent: boolean, isDark: boolean) {
    if (!Capacitor.isNativePlatform()) return
    try {
        if (on) {
            await StatusBar.setStyle({ style: Style.Dark })
            await StatusBar.setBackgroundColor({ color: transparent ? '#00000000' : '#000000' })
        } else {
            await applyStatusBar(isDark)
        }
    } catch (e) {
        console.warn('Status bar update failed:', e)
    }
}
