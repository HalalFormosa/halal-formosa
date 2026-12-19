import { toastController } from '@ionic/vue'
import { i18n } from '@/i18n'
import { isDeviceOnline, markOffline } from '@/utils/connectivity'

/** Network failures (offline, DNS down, etc.) surface as raw fetch/TypeError
 *  messages from supabase-js — this tells those apart from real API errors. */
export function isNetworkError(err: { message?: string } | null | undefined): boolean {
    if (!isDeviceOnline()) return true
    const msg = err?.message?.toLowerCase() || ''
    return msg.includes('failed to fetch') || msg.includes('networkerror') || msg.includes('load failed') || msg.includes('timed out')
}

let lastToastAt = 0
let lastSlowToastAt = 0

/** Brief hint while a stalled request is being retried (throttled). */
export async function notifySlowConnection() {
    const now = Date.now()
    if (now - lastSlowToastAt < 15000) return
    lastSlowToastAt = now
    const toast = await toastController.create({
        message: i18n.global.t('explore.slowConnection'),
        duration: 2500,
        color: 'medium',
        position: 'top',
    })
    await toast.present()
}

/** Shows a plain-language toast for a failed fetch instead of a raw error
 *  message, throttled so a retry loop can't spam the user with duplicates.
 *  Offline failures are shown via the persistent top OfflineBanner instead. */
export async function notifyFetchError(err: { message?: string } | null | undefined) {
    if (isNetworkError(err)) {
        markOffline()
        return
    }

    const now = Date.now()
    if (now - lastToastAt < 4000) return
    lastToastAt = now

    const message = err?.message || i18n.global.t('common.error')

    const toast = await toastController.create({
        message,
        duration: 3000,
        color: 'danger',
        position: 'top',
    })
    await toast.present()
}
