import { supabase } from '@/plugins/supabaseClient'
import { deviceIdHeaders } from '@/utils/deviceIdHeader'

export interface GuestScanStatus {
    enabled: boolean
    availableToday: boolean
    perDay: number
}

export type ScanAccess = 'allow' | 'guest' | 'login'

const DISABLED: GuestScanStatus = { enabled: false, availableToday: false, perDay: 1 }

/** Asks the server whether guest scans are switched on and whether this device still has one today. */
export async function getGuestScanStatus(): Promise<GuestScanStatus> {
    try {
        // The device id lets the server refuse a second guest scan on this phone before the photo is
        // taken (it cannot see the device otherwise). Native only; no id means the old, weaker check.
        const device = await deviceIdHeaders().catch(() => ({}) as Record<string, string>)
        const id = device['x-device-id']
        const { data, error } = await supabase.rpc('guest_scan_status', id ? { p_device: id } : {})
        if (error || !data) return { ...DISABLED }
        return {
            enabled: data.enabled === true,
            availableToday: data.available_today === true,
            perDay: typeof data.per_day === 'number' ? data.per_day : 1,
        }
    } catch {
        return { ...DISABLED }
    }
}

export function isGuestUser(user: { is_anonymous?: boolean } | null | undefined): boolean {
    return user?.is_anonymous === true
}

/** Keeps any existing session, otherwise starts an anonymous one. Never throws. */
export async function ensureGuestSession(): Promise<boolean> {
    try {
        const { data: { session } } = await supabase.auth.getSession()
        if (session) return true
        const { data, error } = await supabase.auth.signInAnonymously()
        return !error && !!data?.session
    } catch {
        return false
    }
}

export function decideScanAccess(input: {
    hasSession: boolean
    isGuestSession: boolean
    guestEnabled: boolean
    guestAvailable: boolean
}): ScanAccess {
    if (input.hasSession && !input.isGuestSession) return 'allow'
    if (!input.guestEnabled || !input.guestAvailable) return 'login'
    return input.hasSession ? 'allow' : 'guest'
}
