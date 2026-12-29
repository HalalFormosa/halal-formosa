// supabase/functions/_shared/guestScan.ts
//
// Guest scan helpers shared by the paid edge functions (google-ocr, google-translate) and the functions that
// refuse anonymous (guest) callers outright. No Deno globals and no URL imports here, so the unit tests can
// import this file from vitest (tests/unit/guestScan.spec.ts). Only Web APIs (Headers, crypto.subtle, atob).

export type GuestReason = 'ok' | 'disabled' | 'used' | 'attempts' | 'device' | 'ip' | 'cap'

// The caller's network address, '' when none is found. Order: cf-connecting-ip, then x-real-ip, then the LAST
// non-empty x-forwarded-for entry. Never the FIRST x-forwarded-for entry: a client can send its own
// x-forwarded-for header, and proxies append to it, so the first entry is whatever the client chose.
//
// VERIFIED 2026-12-05 on production: Supabase's proxy sets cf-connecting-ip to the real caller address, and a
// client-sent X-Forwarded-For value did not reach the function. The x-forwarded-for fallback would give a proxy
// address, so it is only a last resort.
export function clientIp(headers: Headers): string {
  for (const name of ['cf-connecting-ip', 'x-real-ip']) {
    const v = (headers.get(name) ?? '').trim()
    if (v) return v
  }
  const entries = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return entries[entries.length - 1] ?? ''
}

// Hex SHA-256 of `salt:ip`, so the database only ever stores a salted hash of a network address.
// An empty ip gives '' (consume_guest_scan then skips the network limit for that call).
export async function hashIp(ip: string, salt: string): Promise<string> {
  if (!ip) return ''
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${ip}`))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

// The app's device id (header x-device-id, native only). Trimmed; anything that is not 1-100 characters of
// [A-Za-z0-9._-] is dropped ('') rather than cleaned, so a tampered value never becomes someone else's id.
export function cleanDeviceId(raw: string | null): string {
  const v = (raw ?? '').trim()
  return /^[A-Za-z0-9._-]{1,100}$/.test(v) ? v : ''
}

// HTTP 429 body when consume_guest_scan says no; the app shows the sign-in card for error 'guest_scan_limit'.
export function guestRefusalBody(reason: GuestReason): { error: 'guest_scan_limit'; reason: GuestReason } {
  return { error: 'guest_scan_limit', reason }
}

// HTTP 403 body for every function a guest may not use at all.
export const GUEST_NOT_ALLOWED = { error: 'guest_not_allowed' } as const

// Fail-closed body (HTTP 503) when the guest path cannot run safely (e.g. GUEST_IP_SALT is not set).
export const GUEST_SCAN_UNAVAILABLE = { error: 'guest_scan_unavailable' } as const

// Reads the is_anonymous claim of a JWT WITHOUT checking its signature. Use it only to REFUSE or to decide
// whether to verify the token properly (auth.getUser): a forged "anonymous" claim only hurts its sender, and a
// forged "not anonymous" claim gets no more than a caller with no token at all.
export function tokenClaimsAnonymous(token: string): boolean {
  const part = token.split('.')[1]
  if (!part) return false
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
    const claims = JSON.parse(atob(padded))
    return claims?.is_anonymous === true
  } catch {
    return false
  }
}

// The bearer token of a request ('' when none).
export function bearerToken(headers: Headers): string {
  return (headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '').trim()
}

// A guest's text is cut to this length before it is sent to translation. Real ingredient lists are far
// shorter (99% of them under 900 characters), and the label text used for the verdict is never cut.
export const GUEST_MAX_TEXT_CHARS = 1500

export function limitGuestText(text: string): string {
  return text.slice(0, GUEST_MAX_TEXT_CHARS)
}

// Tells the owner that the spike guard closed guest scanning. Never throws: an alert that cannot be
// sent must not fail the scan.
export async function sendGuestPauseAlert(webhook: string, hourly: unknown, send: typeof fetch): Promise<void> {
  if (!webhook) {
    console.error('guest scan paused, but no Discord webhook is set')
    return
  }
  const content = `⏸️ Guest scanning paused for today: ${Number(hourly) || 'too many'} guest scans within one hour. ` +
    'It reopens at 08:00 Taipei time. To reopen now, clear guest_scan_paused_day and raise guest_scan_hourly_limit.'
  try {
    const res = await send(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content }),
      signal: AbortSignal.timeout(3000),
    })
    if (!res.ok) console.error('guest scan pause alert failed:', res.status)
  } catch (e) {
    console.error('guest scan pause alert failed:', e)
  }
}
