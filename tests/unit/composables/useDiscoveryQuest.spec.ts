import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const getSession = vi.fn()
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { auth: { getSession: (...a: unknown[]) => getSession(...a) } } }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }))
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }))
const confetti = vi.fn()
vi.mock('@/composables/usePoints', () => ({ fireConfetti: () => confetti() }))
const record = vi.fn()
const getProgress = vi.fn()
vi.mock('@/services/DiscoverService', () => ({
  DISCOVERY_DWELL_MS: 1500,
  recordProductDiscovery: (...a: unknown[]) => record(...a),
  getDiscoveryProgress: () => getProgress(),
}))

import { useDiscoveryQuest, resetDiscoveryQuestState } from '@/composables/useDiscoveryQuest'

const signedIn = () => getSession.mockResolvedValue({ data: { session: { user: { id: 'u', is_anonymous: false } } } })
const result = (o = {}) => ({ countToday: 3, awardedNow: 5, milestonesHit: [3], isNew: true, guest: false, ...o })

beforeEach(() => { vi.useFakeTimers(); record.mockReset(); getProgress.mockReset(); confetti.mockReset(); resetDiscoveryQuestState(); signedIn() })
afterEach(() => vi.useRealTimers())

describe('useDiscoveryQuest', () => {
  it('records nothing when the user leaves before 1.5 s', async () => {
    const q = useDiscoveryQuest()
    q.startDwell('p1'); await vi.advanceTimersByTimeAsync(1400); q.cancelDwell(); await vi.advanceTimersByTimeAsync(5000)
    expect(record).not.toHaveBeenCalled()
  })

  it('records once after 1.5 s and shows the award briefly', async () => {
    record.mockResolvedValue(result())
    const q = useDiscoveryQuest()
    q.startDwell('p1'); await vi.advanceTimersByTimeAsync(1500)
    expect(record).toHaveBeenCalledTimes(1)
    expect(q.progress.value.countToday).toBe(3)
    expect(q.lastAward.value?.xp).toBe(5)
    await vi.advanceTimersByTimeAsync(700)
    expect(q.lastAward.value).toBeNull()
  })

  it('a product already counted today awards nothing', async () => {
    record.mockResolvedValue(result({ isNew: false, awardedNow: 0 }))
    const q = useDiscoveryQuest()
    q.startDwell('p1'); await vi.advanceTimersByTimeAsync(1500)
    expect(q.lastAward.value).toBeNull()
  })

  it('reaching 10 fires confetti once', async () => {
    record.mockResolvedValue(result({ countToday: 10, awardedNow: 10, milestonesHit: [3, 6, 10] }))
    const q = useDiscoveryQuest()
    q.startDwell('p1'); await vi.advanceTimersByTimeAsync(1500)
    expect(confetti).toHaveBeenCalledTimes(1)
  })

  it('refresh replaces yesterday\'s stale count', async () => {
    const q = useDiscoveryQuest()
    q.progress.value = { countToday: 10, milestonesHit: [3, 6, 10] }
    getProgress.mockResolvedValue({ countToday: 0, milestonesHit: [] })
    await q.refresh()
    expect(q.progress.value.countToday).toBe(0)
  })

  it('guests never call the RPC', async () => {
    getSession.mockResolvedValue({ data: { session: null } })
    const q = useDiscoveryQuest()
    q.startDwell('p1'); await vi.advanceTimersByTimeAsync(3500)
    expect(record).not.toHaveBeenCalled()
  })
})
