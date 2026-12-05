import { Capacitor } from '@capacitor/core'
import { Device } from '@capacitor/device'

/**
 * Header `x-device-id` for the paid scan functions. The server uses it (with the ip) to keep a
 * guest to their free scan per device; members' calls ignore it. Native only: on the web there
 * is no stable device id, so no header is sent.
 */
let cached: Promise<string | null> | null = null

export async function deviceIdHeaders(): Promise<Record<string, string>> {
    if (!Capacitor.isNativePlatform()) return {}
    if (!cached) {
        cached = Device.getId()
            .then(r => (typeof r?.identifier === 'string' && r.identifier ? r.identifier : null))
            .catch(() => null)
    }
    const id = await cached
    if (!id) {
        cached = null // try again on the next call
        return {}
    }
    return { 'x-device-id': id }
}

export function resetDeviceIdCacheForTests() {
    cached = null
}
