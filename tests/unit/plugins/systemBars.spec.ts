import { describe, it, expect, vi, beforeEach } from 'vitest'
import { StatusBar } from '@capacitor/status-bar'

vi.mock('@capacitor/status-bar', () => ({
  StatusBar: { setStyle: vi.fn(), setBackgroundColor: vi.fn() },
  Style: { Dark: 'DARK', Light: 'LIGHT' },
}))
vi.mock('@capgo/capacitor-navigation-bar', () => ({ NavigationBar: { setNavigationBarColor: vi.fn() } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: vi.fn().mockReturnValue(true) } }))

import { BAR_COLORS, setDiscoverStatusBar, initSystemBars } from '@/plugins/systemBars'

// Capacitor: Style.Dark = white icons (for a dark bar), Style.Light = dark icons (for a light bar)
const lum = (hex: string) => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
  return c.reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), 0)
}
const iconsContrast = (style: string, bar: string) => {
  const icon = style === 'DARK' ? 1 : 0 // white or black icons
  const l = lum(bar)
  return (Math.max(icon, l) + 0.05) / (Math.min(icon, l) + 0.05)
}

describe('system bars', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([false, true])('theme restore (dark=%s) pairs the icon style with a bar they can be read on', async (dark) => {
    await setDiscoverStatusBar(false, false, dark)
    const style = vi.mocked(StatusBar.setStyle).mock.calls[0][0].style as unknown as string
    const color = vi.mocked(StatusBar.setBackgroundColor).mock.calls[0][0].color
    expect(color).toBe(dark ? BAR_COLORS.dark : BAR_COLORS.light)
    expect(iconsContrast(style, color)).toBeGreaterThan(7)
  })

  it('full screen media (Discover, Reels) gets white icons on a black or transparent bar', async () => {
    await setDiscoverStatusBar(true, false, false)
    expect(StatusBar.setStyle).toHaveBeenCalledWith({ style: 'DARK' })
    expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: '#000000' })
    await setDiscoverStatusBar(true, true, false)
    expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: '#00000000' })
  })

  it('initSystemBars follows the theme', async () => {
    await initSystemBars(false)
    expect(StatusBar.setStyle).toHaveBeenCalledWith({ style: 'LIGHT' })
    expect(StatusBar.setBackgroundColor).toHaveBeenCalledWith({ color: '#f7f7f8' })
  })
})
