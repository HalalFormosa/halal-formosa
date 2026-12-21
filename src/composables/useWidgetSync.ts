import { Capacitor, registerPlugin } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { compassPoint, qiblaFrom } from '@/utils/qibla/geodesy'

interface WidgetSyncPlugin {
  refresh(): Promise<void>
  // iOS only: stores values in the shared App Group and reloads the widget timelines.
  update(values: Record<string, string>): Promise<void>
}

const WidgetSync = registerPlugin<WidgetSyncPlugin>('WidgetSync')

interface ScanWidgetState {
  loggedIn: boolean
  remaining?: number | null
  unlimited?: boolean
}

// Pushes scan-quota state to the home screen widgets (Android light/dark, iOS WidgetKit).
// No-op on web — the widgets and native plugin only exist on Android and iOS.
export async function syncScanWidget(state: ScanWidgetState) {
  const platform = Capacitor.getPlatform()
  if (platform !== 'android' && platform !== 'ios') return

  try {
    let remainingValue = ''
    if (state.loggedIn) {
      remainingValue = state.unlimited
        ? '∞'
        : (state.remaining != null ? String(Math.max(0, state.remaining)) : '')
    }

    if (platform === 'ios') {
      await WidgetSync.update({
        loggedIn: state.loggedIn ? '1' : '0',
        scansRemaining: remainingValue,
      })
      return
    }

    await Preferences.set({ key: 'widget_logged_in', value: state.loggedIn ? '1' : '0' })
    await Preferences.set({ key: 'widget_scans_remaining', value: remainingValue })

    await WidgetSync.refresh()
  } catch (err) {
    console.warn('[WidgetSync] Failed to sync widget state:', err)
  }
}

interface PrayerWidgetTimes {
  fajr: string
  dhuhr: string
  asr: string
  maghrib: string
  isha: string
}

// Pushes today's prayer times ("HH:mm", 24h) to the widgets. With the user's position it also
// stores the Qibla bearing the widgets show next to the Qibla button.
export async function syncPrayerWidget(times: PrayerWidgetTimes, position?: { lat: number; lng: number } | null) {
  const platform = Capacitor.getPlatform()
  if (platform !== 'android' && platform !== 'ios') return

  try {
    const { fajr, dhuhr, asr, maghrib, isha } = times
    const values: Record<string, string> = { fajr, dhuhr, asr, maghrib, isha }
    if (position && Number.isFinite(position.lat) && Number.isFinite(position.lng)) {
      const bearing = qiblaFrom(position.lat, position.lng).azimuth
      values.qibla = bearing.toFixed(1)
      values.qiblaPoint = compassPoint(bearing)
    }

    if (platform === 'ios') {
      await WidgetSync.update(values)
      return
    }

    for (const key of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      await Preferences.set({ key: `widget_prayer_${key}`, value: values[key] })
    }
    if (values.qibla) {
      await Preferences.set({ key: 'widget_qibla', value: values.qibla })
      await Preferences.set({ key: 'widget_qibla_point', value: values.qiblaPoint })
    }
    await WidgetSync.refresh()
  } catch (err) {
    console.warn('[WidgetSync] Failed to sync prayer times:', err)
  }
}

// Tells the widgets which scan method the user remembered ('ask' | 'camera' | 'gallery' | 'auto' |
// 'live'), so the Scan button is labelled with what it will actually open.
export async function syncScanMethodWidget(method: string) {
  const platform = Capacitor.getPlatform()
  if (platform !== 'android' && platform !== 'ios') return

  try {
    if (platform === 'ios') {
      await WidgetSync.update({ scanMethod: method })
      return
    }
    await Preferences.set({ key: 'widget_scan_method', value: method })
    await WidgetSync.refresh()
  } catch (err) {
    console.warn('[WidgetSync] Failed to sync scan method:', err)
  }
}
