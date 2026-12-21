import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useDailyMissions } from '@/composables/useDailyMissions'
import { supabase } from '@/plugins/supabaseClient'

const award = vi.hoisted(() => vi.fn())
vi.mock('@/composables/usePoints', () => ({
    usePoints: () => ({ awardAndCelebrate: award })
}))

function answer(logs: unknown[], discovered: number) {
    const gte = vi.fn().mockReturnValue({ lt: vi.fn().mockResolvedValue({ data: logs, error: null }) })
    vi.mocked(supabase.from).mockReturnValue({
        select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ in: vi.fn().mockReturnValue({ gte }), gte }) })
    } as any)
    ;(supabase as any).rpc = vi.fn().mockResolvedValue({ data: { count_today: discovered, milestones_hit: [] }, error: null })
}

describe('discover mission', () => {
    beforeEach(() => { award.mockReset(); award.mockResolvedValue(true) })

    it('shows the quest count out of 10 and keeps going back to Discover', async () => {
        answer([], 4)
        const { fetchProgress, missions } = useDailyMissions()
        await fetchProgress()
        const m = missions.value.find(x => x.id === 'discover_products')!
        expect([m.current, m.required, m.completed]).toEqual([4, 10, false])
    })

    it('is complete at 10, never above, and pays nothing itself (the quest already paid 20 XP)', async () => {
        answer([], 14)
        const { fetchProgress, missions } = useDailyMissions()
        await fetchProgress()
        const m = missions.value.find(x => x.id === 'discover_products')!
        expect([m.current, m.completed]).toEqual([10, true])
        expect(award).not.toHaveBeenCalledWith('mission_discover_products')
    })

    it('counts as one of the 5 missions the daily bonus needs', async () => {
        const logs = [
            { activity_type: 'home_page_open', activity_detail: {} },
            { activity_type: 'scan_ingredients_success', activity_detail: { auto_status: 'Syubhah' } },
            { activity_type: 'barcode_scan_success', activity_detail: {} },
            { activity_type: 'explore_place_detail_open', activity_detail: {} },
        ]
        answer(logs, 4)
        const first = useDailyMissions()
        await first.fetchProgress()
        expect(first.bonusReady.value).toBe(false)
        // four missions plus Discover = five, whichever they are
        answer(logs, 10)
        await first.fetchProgress()
        expect(first.bonusReady.value).toBe(true)
    })
})

describe('daily bonus claimed', () => {
    it('counts the day as completed even with missions left', async () => {
        answer([
            { activity_type: 'home_page_open', activity_detail: {} },
            { action: 'daily_mission_bonus' }, // the points log row of the claimed bonus
        ], 0)
        const { fetchProgress, allCompleted, claimedBonus } = useDailyMissions()
        await fetchProgress()
        expect(claimedBonus.value).toBe(true)
        expect(allCompleted.value).toBe(true)
    })
})

describe('useDailyMissions', () => {
    it('should fetch activity logs and calculate progress', async () => {
        const gte = vi.fn().mockReturnValue({
            lt: vi.fn().mockResolvedValue({
                data: [
                    { activity_type: 'home_page_open', activity_detail: {} },
                    { activity_type: 'location_review_success', activity_detail: {} }
                ],
                error: null
            })
        })
        const only = vi.fn().mockReturnValue({ gte })
        vi.mocked(supabase.from).mockReturnValue({
            select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ in: only, gte }) })
        } as any)

        const { fetchProgress, missions } = useDailyMissions()
        await fetchProgress()
        
        const openApp = missions.value.find(m => m.id === 'open_app')
        expect(openApp?.current).toBeGreaterThan(0)

        const reviewPlace = missions.value.find(m => m.id === 'review_place')
        expect(reviewPlace?.current).toBeGreaterThan(0)

        // Only mission activity is asked for, or a busy day passes the API's 1,000-row limit
        expect(only).toHaveBeenCalledWith('activity_type', expect.arrayContaining(['barcode_scan_success']))
    })
})
