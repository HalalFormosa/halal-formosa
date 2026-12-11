import { ref } from 'vue'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { DISCOVERY_DWELL_MS, getDiscoveryProgress, recordProductDiscovery } from '@/services/DiscoverService'
import { fireConfetti } from '@/composables/usePoints'
import type { DiscoveryProgress } from '@/types/Discover'

// Module-level so the chip, the sheet and the details page share one state.
const progress = ref<DiscoveryProgress>({ countToday: 0, milestonesHit: [] })
const lastAward = ref<{ xp: number; at: number } | null>(null)
let timer: ReturnType<typeof setTimeout> | null = null
let awardTimer: ReturnType<typeof setTimeout> | null = null
let resumeBound = false

export function resetDiscoveryQuestState() {
  progress.value = { countToday: 0, milestonesHit: [] }
  lastAward.value = null
  if (timer) clearTimeout(timer)
  if (awardTimer) clearTimeout(awardTimer)
  timer = awardTimer = null
}

async function isSignedIn(): Promise<boolean> {
  const { data } = await supabase.auth.getSession()
  const user = data?.session?.user
  return !!user && user.is_anonymous !== true
}

async function refresh(): Promise<void> {
  if (!(await isSignedIn())) { progress.value = { countToday: 0, milestonesHit: [] }; return }
  progress.value = await getDiscoveryProgress()
}

function cancelDwell() {
  if (timer) { clearTimeout(timer); timer = null }
}

function startDwell(productId: string) {
  cancelDwell()
  timer = setTimeout(async () => {
    timer = null
    try {
      if (!(await isSignedIn())) return
      const before = progress.value.milestonesHit
      const r = await recordProductDiscovery(productId)
      if (r.guest) return
      progress.value = { countToday: r.countToday, milestonesHit: r.milestonesHit }
      if (!r.isNew || r.awardedNow <= 0) return
      lastAward.value = { xp: r.awardedNow, at: Date.now() }
      if (awardTimer) clearTimeout(awardTimer)
      awardTimer = setTimeout(() => { lastAward.value = null }, 600)
      const newly = r.milestonesHit.filter((m) => !before.includes(m))
      const milestone = newly.length ? Math.max(...newly) : r.milestonesHit[r.milestonesHit.length - 1]
      ActivityLogService.log('discover_quest_milestone', { milestone, xp: r.awardedNow })
      if (newly.includes(10)) fireConfetti()
    } catch { /* discovery is a bonus; never disturb the details page */ }
  }, DISCOVERY_DWELL_MS)
}

export function useDiscoveryQuest() {
  // Taipei midnight can pass while the app sleeps: refetch when it comes back.
  if (!resumeBound && Capacitor.isNativePlatform()) {
    resumeBound = true
    CapApp.addListener('resume', () => { void refresh() })
  }
  return { progress, lastAward, refresh, startDwell, cancelDwell }
}
