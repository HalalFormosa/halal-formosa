import { Capacitor } from '@capacitor/core'
import { toastController } from '@ionic/vue'

/** "Remove ads" and our Pro cards: the paywall on a phone, a short note on the web, where Pro can't be bought. */
export async function openRemoveAds(source: string, webNotice: string): Promise<void> {
  // Loaded on the tap, so showing a card does not pull the paywall's code in with it.
  const { presentProPaywall } = await import('@/utils/proPaywall')
  await presentProPaywall(source)
  if (Capacitor.isNativePlatform()) return
  const toast = await toastController.create({ message: webNotice, duration: 2000, position: 'bottom' })
  await toast.present()
}
