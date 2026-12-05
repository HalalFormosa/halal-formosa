import { computed, ref, watch, type ComputedRef, type Ref } from 'vue'
import { currentUser } from '@/composables/userProfile'
import { ActivityLogService } from '@/services/ActivityLogService'
import { getFirstOpenAt } from '@/utils/firstOpen'
import {
    advanceTour,
    currentTourStep,
    isRecentAccount,
    isReplayTour,
    skipTour,
    type TourStep,
} from '@/utils/tourState'

/**
 * Ties one screen to one step of the first-scan tour. `visible` is true only when the stored
 * tour is on this step, the screen says it is ready (its target is on screen and no sheet
 * covers it), and the person is a guest or on an account at most 14 days old.
 */
export function useTourStep(
    step: TourStep,
    opts: { ready: Ref<boolean> },
): {
    visible: ComputedRef<boolean>
    next: () => void
    skip: () => void
    targetTapped: () => void
} {
    // Bumped after every state change so `visible` re-reads localStorage
    const version = ref(0)

    const visible = computed(() => {
        void version.value
        if (!opts.ready.value) return false
        if (currentTourStep(getFirstOpenAt()) !== step) return false
        const user = currentUser.value
        if (user && !isRecentAccount(user.created_at) && !isReplayTour()) return false
        return true
    })

    let shownLogged = false
    watch(
        visible,
        (isVisible) => {
            if (isVisible && !shownLogged) {
                shownLogged = true
                void ActivityLogService.log('tour_step_shown', { step })
            }
        },
        { immediate: true },
    )

    function next() {
        void ActivityLogService.log('tour_next', { step })
        advanceTour(step)
        version.value++
    }

    function skip() {
        void ActivityLogService.log('tour_skipped', { step })
        skipTour()
        version.value++
    }

    function targetTapped() {
        void ActivityLogService.log('tour_tapped_target', { step })
        advanceTour(step)
        version.value++
    }

    return { visible, next, skip, targetTapped }
}
