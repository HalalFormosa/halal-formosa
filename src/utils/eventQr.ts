/** QR payloads for event check-in. Versioned so a later format can change without breaking old screens. */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const DOOR_RE = new RegExp(`^hfe:1:(${UUID}):([0-9a-f]{12})$`)
// No event id in the pass: the server binds it to its event, and a shorter code scans far more reliably
const PASS_RE = new RegExp(`^hfp:1:(${UUID}\\.[0-9a-f]{20})$`)

export const doorPayload = (eventId: string, code: string) => `hfe:1:${eventId}:${code}`
export const passPayload = (pass: string) => `hfp:1:${pass}`

export function parseDoorPayload(text: string): { eventId: string; code: string } | null {
  const m = DOOR_RE.exec(text.trim())
  return m ? { eventId: m[1], code: m[2] } : null
}

export function parsePassPayload(text: string): { pass: string } | null {
  const m = PASS_RE.exec(text.trim())
  return m ? { pass: m[1] } : null
}

/** The server accepts check-ins from 30 minutes before the start until 60 minutes after the end. */
export const checkInOpensAt = (startsAt: string) => new Date(startsAt).getTime() - 30 * 60000
export const checkInClosesAt = (endsAt: string) => new Date(endsAt).getTime() + 60 * 60000

export function checkInOpen(startsAt: string, endsAt: string, now = Date.now()): boolean {
  return now >= checkInOpensAt(startsAt) && now <= checkInClosesAt(endsAt)
}

/** "Sat, Dec 19, 9:30 AM", in the user's language. */
export const formatOpensAt = (startsAt: string, locale: string) =>
  new Date(checkInOpensAt(startsAt)).toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

/** A stable id for this browser/phone so the door-device limit counts devices, not page loads. */
export async function eventDoorDeviceId(): Promise<string> {
  try {
    const { Capacitor } = await import('@capacitor/core')
    if (Capacitor.isNativePlatform()) {
      const { Device } = await import('@capacitor/device')
      const id = (await Device.getId())?.identifier
      if (id && id.length >= 6) return id
    }
  } catch { /* fall back to the stored id */ }
  const KEY = 'hf_door_device_id'
  let id = ''
  try { id = localStorage.getItem(KEY) ?? '' } catch { /* private mode */ }
  if (id.length < 6) {
    id = (globalThis.crypto?.randomUUID?.() ?? `d${Date.now()}${Math.random().toString(36).slice(2)}`)
    try { localStorage.setItem(KEY, id) } catch { /* private mode: a new id each load */ }
  }
  return id
}
