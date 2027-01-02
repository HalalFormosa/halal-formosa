import { watch } from 'vue'
import { App as CapacitorApp } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { i18n } from '@/i18n'
import { supabase, readStoredSession } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { memberIdOf } from '@/utils/guestAwareness'
import { isDeviceOnline, onConnectivityRestored } from '@/utils/connectivity'
import { deepLinkToPath } from '@/utils/urlHost'

// Push notifications straight from Google (Android) and Apple (iPhone). The phone gives us its push address
// (token); register_push_device saves it, with the member signed in here and the app's language, so send-push
// can reach it. Messages without a signed-in member still arrive when they are for everyone.

// Android files messages without a channel under this id, and OneSignal used it too. Creating it ourselves only
// gives it a proper name; what the person already chose for it in the phone's settings stays.
const ANDROID_CHANNEL = 'fcm_fallback_notification_channel'

let token = ''
let saved = ''
let queue: Promise<void> = Promise.resolve()

/** Saves this phone's token under whoever is signed in now. Call after signing in and after signing out. */
export function syncPushDevice(): Promise<void> {
    queue = queue.then(saveDevice).catch((err) => { console.warn('[Push] could not save this phone', err) })
    return queue
}

async function saveDevice(): Promise<void> {
    if (!token) return
    if (!isDeviceOnline()) {
        onConnectivityRestored(() => { void syncPushDevice() })
        return
    }
    const { data: { session } } = await supabase.auth.getSession()
    // An empty session with a login still saved is a failed refresh, not a sign-out: don't unlink the phone.
    if (!session && (await readStoredSession())?.user) return

    const locale = i18n.global.locale.value
    const device = [token, memberIdOf(session?.user), locale].join('|')
    if (device === saved) return
    const { version } = await CapacitorApp.getInfo()
    const { data, error } = await supabase.rpc('register_push_device', {
        p_token: token, p_platform: Capacitor.getPlatform(), p_locale: locale, p_app_version: version,
    })
    if (error) throw error
    if (data) saved = device // false = too many new phones this hour; the next start tries again
}

async function nameChannel(): Promise<void> {
    if (Capacitor.getPlatform() !== 'android') return
    await PushNotifications.createChannel({
        id: ANDROID_CHANNEL, name: i18n.global.t('notifications.title'), importance: 3, visibility: 1,
    })
}

const isAllowed = async () => (await PushNotifications.checkPermissions()).receive === 'granted'

/**
 * Makes sure the phone lets the app show notifications, asking if it still can be asked.
 * False = refused; the person has to turn them on in the phone's settings.
 */
export async function allowPush(): Promise<boolean> {
    if (!await isAllowed() && (await PushNotifications.requestPermissions()).receive !== 'granted') return false
    await PushNotifications.register()
    return true
}

async function askAtLaunch(): Promise<void> {
    const before = (await PushNotifications.checkPermissions()).receive
    if (before === 'denied') return
    const allowed = await allowPush()
    if (before !== 'granted') {
        ActivityLogService.log('permission_result', {
            permission: 'push', status: allowed ? 'granted' : 'denied', source: 'app_launch',
        })
    }
}

/** Call once at start. `openLink` opens one of our own links (myapp:// or halalformosa.com). */
export async function startPush(openLink: (link: string) => void): Promise<void> {
    if (!Capacitor.isNativePlatform()) return
    try {
        // First, so the tap that opened the app is not kept waiting.
        await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
            const link = notification.data?.link
            ActivityLogService.log('push_open', { link: link ?? null })
            if (typeof link !== 'string') return
            if (deepLinkToPath(link)) openLink(link)
            else if (link.startsWith('https://')) Browser.open({ url: link }).catch(console.warn)
        })
        await PushNotifications.addListener('registration', ({ value }) => {
            token = value
            void syncPushDevice()
        })
        await PushNotifications.addListener('registrationError', ({ error }) => {
            console.warn('[Push] the phone got no push token', error)
        })
        // Notifications may have been switched on in the phone's settings meanwhile.
        await CapacitorApp.addListener('resume', async () => {
            if (!token && await isAllowed()) await PushNotifications.register()
        })

        // The rest, such as the permission question, waits until Home is on screen.
        await new Promise((resolve) => setTimeout(resolve, 2000))
        await nameChannel()
        watch(i18n.global.locale, async () => {
            await nameChannel()
            await syncPushDevice()
        })
        await askAtLaunch()
    } catch (err) {
        console.warn('[Push] could not start', err)
    }
}
