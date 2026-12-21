import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useTheme, isDark } from '@/composables/useTheme'
import { StatusBar } from '@capacitor/status-bar'
import { NavigationBar } from '@capgo/capacitor-navigation-bar'

// Mock capacitor plugins
vi.mock('@capacitor/status-bar', () => ({
    StatusBar: {
        setStyle: vi.fn(),
        setBackgroundColor: vi.fn(),
    },
    Style: {
        Dark: 'DARK',
        Light: 'LIGHT',
    }
}))

vi.mock('@capgo/capacitor-navigation-bar', () => ({
    NavigationBar: {
        setNavigationBarColor: vi.fn(),
    }
}))

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: vi.fn().mockReturnValue(true),
    }
}))

describe('useTheme', () => {
    let mockStorage: Record<string, string> = {}

    beforeEach(() => {
        mockStorage = {}
        vi.stubGlobal('localStorage', {
            getItem: vi.fn((key: string) => mockStorage[key] || null),
            setItem: vi.fn((key: string, value: string) => { mockStorage[key] = value }),
        })

        // Mock document.documentElement.classList
        vi.stubGlobal('document', {
            documentElement: {
                classList: {
                    toggle: vi.fn(),
                }
            }
        })
        
        // Mock matchMedia
        vi.stubGlobal('window', {
            matchMedia: vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn() })
        })

        vi.clearAllMocks()
    })

    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('should toggle dark palette correctly and update styles natively', async () => {
        const { toggleDarkPalette } = useTheme()
        
        await toggleDarkPalette(true)
        
        expect(isDark.value).toBe(true)
        expect(document.documentElement.classList.toggle).toHaveBeenCalledWith('ion-palette-dark', true)
        expect(localStorage.setItem).toHaveBeenCalledWith('preferred-theme', 'dark')
        
        // The bar takes the page's colour, with icons that contrast: dark page, white icons (Capacitor's Style.Dark)
        expect(StatusBar.setStyle).toHaveBeenCalledWith({ style: 'DARK' })
        expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: '#1e1e1e' })
        expect(NavigationBar.setNavigationBarColor).toHaveBeenCalledWith({
            color: '#1e1e1e',
            darkButtons: false
        })
    })

    it('light theme: light bar with dark icons (never dark icons on a dark bar, or white on white)', async () => {
        const { toggleDarkPalette } = useTheme()

        await toggleDarkPalette(false)

        expect(StatusBar.setStyle).toHaveBeenCalledWith({ style: 'LIGHT' })
        expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: '#f7f7f8' })
        expect(NavigationBar.setNavigationBarColor).toHaveBeenCalledWith({
            color: '#f7f7f8',
            darkButtons: true
        })
    })

    it('should initialize theme based on localStorage preference', () => {
        mockStorage['preferred-theme'] = 'dark'
        const { initTheme } = useTheme()
        
        initTheme()
        
        expect(isDark.value).toBe(true)
    })

    it('should fallback to media query if no preference saved', () => {
        vi.stubGlobal('window', {
            matchMedia: vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn() })
        })

        const { initTheme } = useTheme()
        initTheme()
        
        expect(isDark.value).toBe(true)
    })
})
