import { computed, ref, type ComputedRef, type Ref } from 'vue'
import { onIonViewDidEnter, onIonViewWillLeave } from '@ionic/vue'

/**
 * `ready` for a tab's tutorial: true only while the tab is on screen, after a short pause so the
 * screen has settled (lists drawn, sheets and announcements given their chance), and while
 * `blocked` is false (a sheet or modal covering the targets). Ionic keeps tab pages mounted, so
 * the enter and leave hooks, not mounting, say when the tab is really showing.
 */
export function useTabTourReady(blocked?: Ref<boolean>, settleMs = 1500): ComputedRef<boolean> {
    const onScreen = ref(false)
    const settled = ref(false)
    let timer: ReturnType<typeof setTimeout> | null = null

    const clear = () => {
        if (timer) {
            clearTimeout(timer)
            timer = null
        }
    }

    onIonViewDidEnter(() => {
        onScreen.value = true
        clear()
        timer = setTimeout(() => { settled.value = true }, settleMs)
    })

    onIonViewWillLeave(() => {
        onScreen.value = false
        settled.value = false
        clear()
    })

    return computed(() => onScreen.value && settled.value && !blocked?.value)
}
