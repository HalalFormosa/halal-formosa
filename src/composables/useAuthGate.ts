import { computed } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { supabase } from '@/plugins/supabaseClient'

/**
 * Why someone landed on /login or /signup. The router guard sends guests there with
 * ?redirect=<where they were going>, and the most common case by far is tapping
 * Scan Ingredients on Home. Telling them that ("Sign in to scan ingredients")
 * beats a generic "Please login to continue".
 */
export type AuthGateReason = 'scan' | 'generic'

export function redirectOf(route: RouteLocationNormalizedLoaded): string | null {
  const r = route.query.redirect
  const v = typeof r === 'string' ? r : Array.isArray(r) ? r[0] : null
  return typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : null
}

export function useAuthGate(route: RouteLocationNormalizedLoaded) {
  const redirect = computed(() => redirectOf(route))
  const reason = computed<AuthGateReason>(() =>
    redirect.value?.startsWith('/scan') ? 'scan' : 'generic'
  )
  return { redirect, reason }
}

/** A password Supabase is likely to reject: too short, or one of the most common ones.
 *  Supabase also checks leaked-password lists on the server; this only catches the obvious
 *  cases before the user submits (133 sign-ups failed on "weak password" in 90 days). */
const COMMON_PASSWORDS = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890', '111111', '000000', '123123',
  'password', 'password1', 'password123', 'qwerty', 'qwerty123', 'abc123', 'iloveyou',
  'admin', 'welcome', 'letmein', 'asdfgh', 'asdfghjkl', '654321', '987654321', 'abcdef',
  'bismillah', 'allahuakbar', 'muhammad', 'indonesia', 'taiwan', 'halal', 'halalformosa',
])

export const MIN_PASSWORD_LENGTH = 6

export function passwordChecks(password: string) {
  const longEnough = password.length >= MIN_PASSWORD_LENGTH
  const notCommon = longEnough && !COMMON_PASSWORDS.has(password.toLowerCase())
    && !/^(.)\1+$/.test(password) // not one repeated character
  return { longEnough, notCommon }
}

/** Apple shares the person's name only on their very first sign-in, and only to the app,
 *  not to Supabase, so half of Apple accounts had no name. Keep it in the auth metadata,
 *  where the first-run setup picks it up. Best effort: never blocks the sign-in. */
export async function saveAppleName(givenName?: string | null, familyName?: string | null) {
  const fullName = [givenName, familyName].filter(Boolean).join(' ').trim()
  if (!fullName) return
  try {
    const { data } = await supabase.auth.getUser()
    const meta = data.user?.user_metadata ?? {}
    if (meta.full_name || meta.display_name || meta.name) return
    await supabase.auth.updateUser({ data: { full_name: fullName, display_name: fullName } })
  } catch { /* keep going without the name */ }
}

const MAX_CODE_LENGTH = 10
const MIN_CODE_LENGTH = 6

/** Email-code input: digits only, so a pasted "482 913" or "Code: 482913" becomes 482913. */
export function digitsOnly(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, MAX_CODE_LENGTH)
}

/**
 * A paste or the keyboard's one-time-code suggestion delivers the whole code in one input
 * event, so the code screen verifies straight away. Typing digit by digit still waits for
 * the Verify button, so a half-typed or mistyped code is never sent.
 */
export function arrivedAllAtOnce(previous: string, next: string): boolean {
  return next.length - previous.length >= 2 && next.length >= MIN_CODE_LENGTH
}
