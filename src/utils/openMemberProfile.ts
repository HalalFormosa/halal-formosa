import { toastController } from '@ionic/vue'
import type { Router } from 'vue-router'
import { supabase } from '@/plugins/supabaseClient'

/**
 * Opens the profile page for a leaderboard member. That page is keyed by one of the person's products, so a private
 * person still only appears as their alias there. Returns false (after a short toast) when they have no product yet.
 */
export async function openMemberProfile(router: Router, userId: string, noProfileMessage: string): Promise<boolean> {
  const { data } = await supabase.rpc('discover_product_of_user', { p_user: userId })
  if (typeof data === 'string' && data) {
    await router.push('/contributor/' + data)
    return true
  }
  const toast = await toastController.create({ message: noProfileMessage, duration: 2200, position: 'bottom' })
  await toast.present()
  return false
}
