import { alertController, toastController } from '@ionic/vue'
import { supabase } from '@/plugins/supabaseClient'
import { i18n } from '@/i18n'

const REASONS = ['scam', 'not_halal', 'wrong_item', 'no_show', 'spam', 'inappropriate', 'other'] as const

/** Asks for a reason and files a report on a store, drop, post or link. Admins review them. */
export async function reportMarketplaceItem(
  targetType: 'store' | 'drop' | 'post' | 'order' | 'group_link' | 'form_link',
  targetId: string,
): Promise<boolean> {
  const t = i18n.global.t as (k: string) => string
  const alert = await alertController.create({
    header: t('marketplace.report.title'),
    message: t('marketplace.report.body'),
    inputs: REASONS.map((r, i) => ({ type: 'radio' as const, label: t('marketplace.report.reasons.' + r), value: r, checked: i === 0 })),
    buttons: [{ text: t('marketplace.orders.keep'), role: 'cancel' }, { text: t('marketplace.report.send'), role: 'confirm' }],
  })
  await alert.present()
  const { role, data } = await alert.onDidDismiss()
  if (role !== 'confirm') return false
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return false
  const { error } = await supabase.from('marketplace_reports').insert({
    reporter_id: session.user.id, target_type: targetType, target_id: targetId, reason: data?.values || 'other',
  })
  // A second report on the same thing hits the unique key: treat it as already sent.
  const ok = !error || error.code === '23505'
  const toast = await toastController.create({ message: ok ? t('marketplace.report.sent') : t('marketplace.errors.generic'), duration: 2500, color: ok ? 'success' : 'danger', position: 'bottom' })
  toast.present()
  return ok
}
