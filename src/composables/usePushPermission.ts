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
    const { allowPush } = await import('@/services/PushService')
    return (await allowPush()) ? 'granted' : 'denied'
  } catch {
    return 'denied'
  }
}
