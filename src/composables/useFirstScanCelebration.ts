import { toastController } from '@ionic/vue'
import { currentUser } from '@/composables/userProfile'
import { fireConfetti } from '@/composables/usePoints'
import { ActivityLogService } from '@/services/ActivityLogService'
import { i18n } from '@/i18n'
import { getFirstOpenAt } from '@/utils/firstOpen'
import { currentTourStep } from '@/utils/tourState'

/**
 * A small "you did it" moment on a new user's first successful ingredient scan: the payoff of
 * onboarding, so the place to celebrate (not the sign-up form). Once per account, and only for
 * accounts created in the last 14 days, so existing users don't get it after an update.
 *
 * Confetti only for Halal / Muslim-friendly. Most first scans come back Syubhah or Haram, and
 * confetti over "Haram" would read as celebrating the verdict; those get the calm message only.
 * Nothing here blocks the result screen, and confetti is skipped when the phone asks for less motion.
 */
const NEW_ACCOUNT_DAYS = 14

function storageKey(userId: string) {
  return `hf_first_scan_celebrated:${userId}`
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

export async function celebrateFirstScan(verdict: string | null | undefined) {
  const user = currentUser.value
  if (!user?.id) return

  const createdAt = user.created_at ? new Date(user.created_at).getTime() : NaN
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > NEW_ACCOUNT_DAYS * 86_400_000) return

  try {
    if (localStorage.getItem(storageKey(user.id))) return
    localStorage.setItem(storageKey(user.id), new Date().toISOString())
  } catch {
    return // no storage: skip rather than risk celebrating every scan
  }

  const positive = verdict === 'Halal' || verdict === 'Muslim-friendly'
  if (positive && !prefersReducedMotion()) fireConfetti()

  ActivityLogService.log('onboarding_first_scan_tip', { step: 'first_scan_celebrated', verdict: verdict ?? null })

  // The tour's colours step is the follow-up on this first result; two messages would collide
  if (currentTourStep(getFirstOpenAt()) === 'verdict-colors') return

  const t = i18n.global.t
  try {
    const toast = await toastController.create({
      message: String(t('scanIngredients.firstScan.message')),
      header: String(t('scanIngredients.firstScan.title')),
      duration: 3500,
      position: 'top',
      cssClass: 'first-scan-toast',
    })
    await toast.present()
  } catch { /* the toast is a nicety */ }
}
