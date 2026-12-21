import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { Network } from '@capacitor/network'

// navigator.onLine is unreliable inside Android's WebView — it can keep
// reporting `true` after wifi/data is turned off, since it only reflects
// whether *a* network interface exists, not real connectivity. On native
// platforms we track Capacitor's Network plugin instead, which queries the
// OS directly; on web, navigator.onLine is the only signal available.
let cachedOnline = navigator.onLine
export const isOffline = ref(!cachedOnline)
let restoredCallbacks: Array<() => void> = []

function setOnline(value: boolean) {
    const wasOffline = !cachedOnline
    cachedOnline = value
    isOffline.value = !value
    if (value && wasOffline && restoredCallbacks.length) {
        const callbacks = restoredCallbacks
        restoredCallbacks = []
        callbacks.forEach(cb => { try { cb() } catch { /* one callback must not block the rest */ } })
    }
}

if (Capacitor.isNativePlatform()) {
    Network.getStatus()
        .then(status => {
            cachedOnline = status.connected
            isOffline.value = !status.connected
        })
        .catch(() => { /* keep navigator.onLine fallback */ })

    Network.addListener('networkStatusChange', status => setOnline(status.connected))
} else {
    window.addEventListener('online', () => setOnline(true))
    window.addEventListener('offline', () => setOnline(false))
}

/** Mark the UI offline when a network request fails, even if the OS still reports a link. */
export function markOffline(): void {
    isOffline.value = true
}

/** Clear the request-level offline flag once a network request succeeds. */
export function markOnline(): void {
    const wasOffline = isOffline.value
    isOffline.value = false
    if (wasOffline && cachedOnline && restoredCallbacks.length) {
        const callbacks = restoredCallbacks
        restoredCallbacks = []
        callbacks.forEach(cb => { try { cb() } catch { /* one callback must not block the rest */ } })
    }
}

/** Run `callback` once, the next time the device goes from offline to online. */
export function onConnectivityRestored(callback: () => void): void {
    restoredCallbacks.push(callback)
}

/** Best-effort synchronous connectivity check for guarding offline fallbacks. */
export function isDeviceOnline(): boolean {
    return cachedOnline && !isOffline.value
}
