import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { alertController, toastController } from '@ionic/vue'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { marketplaceErrorMessage, reelPostFrom, type ReelTarget } from '@/services/MarketplaceService'

/** One tap posts a pre-order or product to Reels with what the seller already filled in, with an Undo. */
export function usePostToReels() {
  const { t } = useI18n()
  const posting = ref(false)

  async function toast(message: string, color = 'success', undoId?: string) {
    const el = await toastController.create({
      message,
      color,
      position: 'bottom',
      duration: undoId ? 6000 : 3000,
      buttons: undoId ? [{ text: t('marketplace.sellerPosts.undo'), handler: () => { void undo(undoId) } }] : [],
    })
    await el.present()
  }

  async function undo(id: string) {
    const { error } = await supabase.from('store_promo_posts').delete().eq('id', id)
    if (error) return toast(marketplaceErrorMessage(error), 'danger')
    await toast(t('marketplace.sellerPosts.undone'), 'medium')
  }

  async function postAgain(): Promise<boolean> {
    const alert = await alertController.create({
      header: t('marketplace.sellerPosts.againTitle'),
      buttons: [{ text: t('marketplace.orders.keep'), role: 'cancel' }, { text: t('marketplace.sellerPosts.publish'), role: 'confirm' }],
    })
    await alert.present()
    return (await alert.onDidDismiss()).role === 'confirm'
  }

  async function postToReels(target: ReelTarget) {
    if (posting.value) return
    posting.value = true
    try {
      const column = target.dropId ? 'drop_id' : 'product_id'
      const { data: live } = await supabase.from('store_promo_posts').select('id')
        .eq(column, (target.dropId || target.productId)!).eq('status', 'published').limit(1)
      if (live?.length && !(await postAgain())) return
      const post = await reelPostFrom(target)
      if (!post.images.length) return await toast(t('marketplace.sellerPosts.needPhoto'), 'warning')
      const { data, error } = await supabase.from('store_promo_posts').insert(post).select('id').single()
      if (error) throw error
      ActivityLogService.log('store_reel_post', { drop_id: target.dropId ?? null, product_id: target.productId ?? null })
      await toast(t('marketplace.sellerPosts.published'), 'success', data.id)
    } catch (err) {
      await toast(marketplaceErrorMessage(err), 'danger')
    } finally {
      posting.value = false
    }
  }

  return { posting, postToReels }
}
