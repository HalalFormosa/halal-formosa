import { Capacitor } from '@capacitor/core'

/**
 * Makes sure the phone lets the app show notifications, asking if it has not been asked yet.
 * 'unavailable' = not a phone app (the web build), so there is nothing to ask and the choice is only saved.
 * 'denied' = the phone refuses notifications; the person has to turn them on in the phone's settings.
 */
export type PushPermission = 'granted' | 'denied' | 'unavailable'

export async function ensurePushPermission(): Promise<PushPermission> {
  if (!Capacitor.isNativePlatform()) return 'unavailable'
  try {
    const { default: OneSignal } = await import('onesignal-cordova-plugin')
    if (await OneSignal.Notifications.hasPermission()) return 'granted'
    // true: if the phone already said no once, offer to open the app's notification settings
    const accepted = await OneSignal.Notifications.requestPermission(true)
    return accepted ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}
