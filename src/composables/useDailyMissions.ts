import { i18n } from '@/i18n'
const t = (key: string) => i18n.global.t(key)
import { ref, computed } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { usePoints } from '@/composables/usePoints'
import { ActivityLogService } from '@/services/ActivityLogService'
import { isGuestUser } from '@/services/GuestScanService'
import { getDiscoveryProgress } from '@/services/DiscoverService'

dayjs.extend(utc)
dayjs.extend(timezone)

export interface Mission {
    id: string
    label: string
    required: number
    current: number
    points: number
    completed: boolean
    icon: string
}

const missions = ref<Mission[]>([
    {
        id: 'open_app',
        get label() { return t('missionNames.open_app') },
        required: 1,
        current: 0,
        points: 5,
        completed: false,
        icon: 'home-outline'
    },
    {
        id: 'scan_ingredients',
        get label() { return t('missionNames.scan_ingredients') },
        required: 1,
        current: 0,
        points: 5,
        completed: false,
        icon: 'scan-outline'
    },
    {
        id: 'scan_barcode',
        get label() { return t('missionNames.scan_barcode') },
        required: 1,
        current: 0,
        points: 5,
        completed: false,
        icon: 'barcode-outline'
    },
    {
        id: 'find_muslim_friendly',
        get label() { return t('missionNames.find_muslim_friendly') },
        required: 1,
        current: 0,
        points: 5,
        completed: false,
        icon: 'heart-outline'
    },
    {
        id: 'view_place_details',
        get label() { return t('missionNames.view_place_details') },
        required: 1,
        current: 0,
        points: 5,
        completed: false,
        icon: 'location-outline'
    },
    {
        // Counts the products opened today (the Discovery Quest). Its XP is paid by the quest itself at 3, 6 and 10: 5 + 5 + 10.
        id: 'discover_products',
        get label() { return t('missionNames.discover_products') },
        required: 10,
        current: 0,
        points: 20,
        completed: false,
        icon: 'compass-outline'
    },
    {
        id: 'add_product',
        get label() { return t('missionNames.add_product') },
        required: 1,
        current: 0,
        points: 10,
        completed: false,
        icon: 'add-circle-outline'
    },
    {
        id: 'review_place',
        get label() { return t('missionNames.review_place') },
        required: 1,
        current: 0,
        points: 10,
        completed: false,
        icon: 'star-outline'
    }
])

const loading = ref(false)
const claimedBonus = ref(false)
// Paid when the task itself is done, not when the mission list sees it
const BONUS_NEEDED = 5
const PAID_ELSEWHERE = ['add_product', 'discover_products']

// Lets a caller elsewhere in the app (e.g. the notifications feed's "Daily
// Mission still available" nudge) ask DailyMissions.vue to open its details
// modal, without needing a route query param — a plain reactive flag avoids
// any timing dependency on route-guard/auth-check/mount-order sequencing
// across navigation, since DailyMissions.vue just watches it immediately at
// setup regardless of when it was set.
const openModalRequested = ref(false)
function requestOpenMissionsModal() {
  openModalRequested.value = true
}

const claimedMissions = ref<Record<string, boolean>>({})
// The log types the missions count. The query must ask for only these: the API returns at most 1,000
// rows, and a busy day of screen views and impressions pushes later scans past that.
const COUNTED_ACTIVITY = [
    'home_page_open',
    'scan_ingredients_success',
    'barcode_scan_success',
    'explore_place_detail_open',
    'add_product_success',
    'add_place_success',
    'location_review_success',
]

const awardingMissions = new Set<string>() // 🛡️ Prevent double-awarding during rapid refresh

export function useDailyMissions() {
    const { awardAndCelebrate } = usePoints()

    // Once the daily bonus is claimed the day's missions are done: the rest no longer nag
    // (red count, notification, tab badge).
    const allCompleted = computed(() => {
        return claimedBonus.value || missions.value.every(m => m.completed)
    })
    // The daily bonus needs any 5 missions, whichever they are.
    const bonusDone = computed(() => missions.value.filter(m => m.completed).length)
    const bonusReady = computed(() => bonusDone.value >= BONUS_NEEDED)
    const bonusProgress = computed(() => Math.min(bonusDone.value / BONUS_NEEDED, 1))

    async function fetchProgress() {
        loading.value = true
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user || isGuestUser(user)) return // missions award points: members only

            // 🕒 Calculate "Today" in Taipei (+8)
            const today = dayjs().tz('Asia/Taipei').startOf('day').toISOString()
            const tomorrow = dayjs().tz('Asia/Taipei').endOf('day').toISOString()

            // 1️⃣ Fetch activity logs (Source of Truth)
            const { data: logs, error } = await supabase
                .from('activity_log')
                .select('activity_type, activity_detail')
                .eq('user_id', user.id)
                .in('activity_type', COUNTED_ACTIVITY)
                .gte('created_at', today)
                .lt('created_at', tomorrow)

            if (error) {
                console.warn('[Missions] activity_log query error:', error.message)
                return
            }

            // Reset progress
            missions.value.forEach(m => {
                m.current = 0
                m.completed = false
            })

            // --- Process Logs ---
            logs?.forEach(log => {
                let detail = log.activity_detail
                if (typeof detail === 'string') {
                    try { detail = JSON.parse(detail) } catch { detail = {} }
                }

                switch (log.activity_type) {
                    case 'scan_ingredients_success': {
                        const mScan = missions.value.find(m => m.id === 'scan_ingredients')
                        if (mScan && mScan.current < mScan.required) mScan.current++

                        if (detail?.auto_status === 'Muslim-friendly') {
                            const mMF = missions.value.find(m => m.id === 'find_muslim_friendly')
                            if (mMF && mMF.current < mMF.required) mMF.current++
                        }
                        break
                    }

                    case 'explore_place_detail_open': {
                        const mView = missions.value.find(m => m.id === 'view_place_details')
                        if (mView && mView.current < mView.required) mView.current++
                        break
                    }

                    case 'home_page_open': {
                        const mOpen = missions.value.find(m => m.id === 'open_app')
                        if (mOpen && mOpen.current < mOpen.required) mOpen.current++
                        break
                    }

                    case 'barcode_scan_success': {
                        const mBarcode = missions.value.find(m => m.id === 'scan_barcode')
                        if (mBarcode && mBarcode.current < mBarcode.required) mBarcode.current++
                        break
                    }

                    case 'add_product_success':
                    case 'add_place_success': {
                        const mAddProd = missions.value.find(m => m.id === 'add_product')
                        if (mAddProd && mAddProd.current < mAddProd.required) mAddProd.current++

                        if (log.activity_type === 'add_product_success') {
                            // 🟢 Also count for "Scan Barcode" mission (implicitly done during add)
                            const mBarcode = missions.value.find(m => m.id === 'scan_barcode')
                            if (mBarcode && mBarcode.current < mBarcode.required) mBarcode.current++

                            // 🟢 Also count for "Scan Ingredients" mission
                            const mScan = missions.value.find(m => m.id === 'scan_ingredients')
                            if (mScan && mScan.current < mScan.required) mScan.current++

                            // 🟢 Also count for "Find muslim-friendly product" if status matches
                            if (detail?.status === 'Muslim-friendly') {
                                const mMF = missions.value.find(m => m.id === 'find_muslim_friendly')
                                if (mMF && mMF.current < mMF.required) mMF.current++
                            }
                        }
                        break
                    }
                    case 'location_review_success': {
                        const mReview = missions.value.find(m => m.id === 'review_place')
                        if (mReview && mReview.current < mReview.required) mReview.current++
                        break
                    }
                }
            })

            // Discovered products come from the quest's own count, not the activity log
            const discovery = missions.value.find(m => m.id === 'discover_products')
            if (discovery) discovery.current = Math.min((await getDiscoveryProgress()).countToday, discovery.required)

            // Fetch point logs to determine claimed status
            const { data: pointLogs } = await supabase
                .from('point_logs')
                .select('action')
                .eq('user_id', user.id)
                .gte('created_at', today)
                .lt('created_at', tomorrow)

            const logActions = pointLogs?.map(pl => pl.action) || []

            // Update completion status and claimed status
            missions.value.forEach(m => {
                const missionClaimAction = `mission_${m.id}`
                claimedMissions.value[m.id] = logActions.includes(missionClaimAction)

                // For add_product, it might have its own action
                if (m.id === 'add_product' && logActions.includes('add_product')) {
                    m.current = Math.max(m.current, 1)
                    claimedMissions.value[m.id] = true
                }

                if (m.current >= m.required) {
                    m.completed = true
                    // except the ones that are paid by the task itself (see PAID_ELSEWHERE)
                    if (
                        !claimedMissions.value[m.id] &&
                        !awardingMissions.has(m.id) &&
                        !PAID_ELSEWHERE.includes(m.id)
                    ) {
                        console.log(`[Missions] Awarding points for: ${missionClaimAction}`)
                        awardingMissions.add(m.id)
                        ActivityLogService.log('mission_completed', { mission_id: m.id })

                        awardAndCelebrate(missionClaimAction).finally(() => {
                            // We keep it in the set for a few seconds to let DB catch up
                            setTimeout(() => {
                                awardingMissions.delete(m.id)
                            }, 5000)
                        })

                        claimedMissions.value[m.id] = true
                    }
                }
            })

            claimedBonus.value = logActions.includes('daily_mission_bonus')

            // Auto-award the bonus as soon as 5 missions are done,
            // instead of waiting for the user to tap the bonus card.
            if (bonusReady.value && !claimedBonus.value) {
                await checkAndAwardBonus()
            }

        } catch (err) {
            console.error('Error fetching mission progress:', err)
        } finally {
            loading.value = false
        }
    }

    async function checkAndAwardBonus() {
        if (bonusReady.value && !claimedBonus.value && !awardingMissions.has('daily_bonus')) {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user || isGuestUser(user)) return

            console.log('[Missions] Awarding daily bonus...')
            awardingMissions.add('daily_bonus')
            ActivityLogService.log('daily_mission_bonus_claimed')

            await awardAndCelebrate('daily_mission_bonus').finally(() => {
                setTimeout(() => {
                    awardingMissions.delete('daily_bonus')
                }, 5000)
            })

            claimedBonus.value = true
        }
    }

    return {
        missions,
        loading,
        claimedBonus,
        allCompleted,
        bonusReady,
        bonusProgress,
        openModalRequested,
        requestOpenMissionsModal,
        fetchProgress,
        checkAndAwardBonus
    }
}
