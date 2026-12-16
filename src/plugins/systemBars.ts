import { Style, StatusBar } from '@capacitor/status-bar'
import { NavigationBar } from '@capgo/capacitor-navigation-bar'
import { Capacitor } from '@capacitor/core'

/**
 * Legacy init function. 
 * Now dynamic updates are handled in useTheme.ts
 */
export async function initSystemBars(isDark: boolean = false) {
    if (!Capacitor.isNativePlatform()) return

    try {
        if (isDark) {
            await StatusBar.setStyle({ style: Style.Light })
            await StatusBar.setBackgroundColor({ color: '#1c1c1d' })
            await NavigationBar.setNavigationBarColor({
                color: '#1c1c1d',
                darkButtons: false,
            })
        } else {
            await StatusBar.setStyle({ style: Style.Dark })
            await StatusBar.setBackgroundColor({ color: '#ffffff' })
            await NavigationBar.setNavigationBarColor({
                color: '#ffffff',
                darkButtons: true,
            })
        }
    } catch (e) {
        console.warn('System bars init failed:', e)
    }
}

/**
 * Discover runs full screen: white icons on a transparent (Pro) or black (ad strip on top) status bar.
 * Turning it off puts the normal theme colours back.
 */
export async function setDiscoverStatusBar(on: boolean, transparent: boolean, isDark: boolean) {
    if (!Capacitor.isNativePlatform()) return
    try {
        if (on) {
            // Capacitor's names describe the bar's background: Style.Dark = a dark bar, so white icons.
            await StatusBar.setStyle({ style: Style.Dark })
            await StatusBar.setBackgroundColor({ color: transparent ? '#00000000' : '#000000' })
        } else if (isDark) {
            await StatusBar.setStyle({ style: Style.Dark })
            await StatusBar.setBackgroundColor({ color: '#ffffff' })
        } else {
            await StatusBar.setStyle({ style: Style.Light })
            await StatusBar.setBackgroundColor({ color: '#1c1c1d' })
        }
    } catch (e) {
        console.warn('Status bar update failed:', e)
    }
}
