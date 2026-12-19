import { reactive } from 'vue'
import { useRouter } from 'vue-router'
import { toastController } from '@ionic/vue'
import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { heart } from 'ionicons/icons'
import { supabase } from '@/plugins/supabaseClient'
import { i18n } from '@/i18n'
import { ActivityLogService } from '@/services/ActivityLogService'
import { setProductLove } from '@/services/DiscoverService'
import type { LoveSource } from '@/types/Discover'

interface LoveState { loved: boolean; count: number }
interface Pending { desired: boolean; confirmed: LoveState }

// Module-level so the feed, the details page and the Loved list always agree.
const states = reactive<Record<string, LoveState>>({})
const pending = new Map<string, Pending>()

export function resetLovesState() {
  Object.keys(states).forEach((k) => delete states[k])
  pending.clear()
  addedShown = false
}

const surfaceOf = (source: LoveSource) => (source === 'feed' ? 'discover_feed' : 'details')

async function showError() {
  try {
    const toast = await toastController.create({ message: i18n.global.t('discover.love.error'), duration: 2000, position: 'bottom', color: 'dark' })
    await toast.present()
  } catch { /* the toast is a courtesy */ }
}

// "Added to Loved · See all": once per app session, so a run of double-taps doesn't stack toasts.
let addedShown = false
async function showAdded(openLoved: () => void) {
  if (addedShown) return
  addedShown = true
  try {
    const toast = await toastController.create({
      message: i18n.global.t('discover.love.added'), duration: 2500, position: 'bottom', color: 'dark', icon: heart, cssClass: 'love-added-toast',
      buttons: [{ text: i18n.global.t('discover.love.seeAll'), handler: openLoved }],
    })
    await toast.present()
  } catch { /* the toast is a courtesy */ }
}

function lightHaptic() {
  if (!Capacitor.isNativePlatform()) return
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => { /* not critical */ })
}

export function useLoves() {
  const router = useRouter()

  function stateOf(productId: string): LoveState {
    return states[productId] ?? { loved: false, count: 0 }
  }

  /** Learn each product's love state from server rows. A product with a request in flight keeps its optimistic state. */
  function seed(posts: Array<{ id: string; viewerLoved: boolean; loveCount: number }>) {
    for (const p of posts) {
      if (pending.has(p.id)) continue
      states[p.id] = { loved: p.viewerLoved, count: p.loveCount }
    }
  }

  async function toggle(productId: string, source: LoveSource, opts: { forceLove?: boolean } = {}): Promise<void> {
    const { data } = await supabase.auth.getSession()
    const user = data?.session?.user
    if (!user || user.is_anonymous === true) {
      router.push('/login?redirect=/search')
      return
    }

    const cur = stateOf(productId)
    if (opts.forceLove && cur.loved) return // a double-tap must never unlove
    const target = opts.forceLove ? true : !cur.loved

    // Optimistic: the heart answers instantly.
    states[productId] = { loved: target, count: Math.max(0, cur.count + (target ? 1 : -1)) }
    if (target) lightHaptic()

    // A request is already running for this product: just remember the newest intent; the running loop sends it.
    const running = pending.get(productId)
    if (running) { running.desired = target; return }

    const job: Pending = { desired: target, confirmed: { loved: cur.loved, count: cur.count } }
    pending.set(productId, job)
    try {
      for (;;) {
        const want = job.desired
        const count = await setProductLove(productId, want, surfaceOf(source))
        job.confirmed = { loved: want, count }
        ActivityLogService.log(want ? 'product_love' : 'product_unlove', { product_id: productId, source })
        if (job.desired === want) break // nothing newer was asked for meanwhile
      }
      states[productId] = { ...job.confirmed }
      if (job.confirmed.loved && source === 'feed') void showAdded(() => router.push('/profile/saved-items'))
    } catch {
      states[productId] = { ...job.confirmed }
      void showError()
    } finally {
      pending.delete(productId)
    }
  }

  return { stateOf, seed, toggle }
}
