import { ref } from 'vue'
import router from '@/router'

export default function useDisclaimer() {
    const showSimpleDisclaimer = ref(false)
    const showDetailedDisclaimer = ref(false)

    const DISCLAIMER_ACK_KEY = 'disclaimerAccepted'
    const DISCLAIMER_COUNT_KEY = 'disclaimerScanCount'

    /**
     * Show the full-screen disclaimer until the person accepts it, then never again.
     * It used to come back every 5 scans, which for free users (5 scans a day) meant about
     * once a day in front of the camera. Every result still carries the short reminder
     * (scanIngredients.details.disclaimerNote), so the message isn't lost.
     */
    function maybeShowDisclaimer() {
        const accepted = localStorage.getItem(DISCLAIMER_ACK_KEY) === 'true'
        if (!accepted) {
            showSimpleDisclaimer.value = true
            return true // means "modal is showing, wait for user action"
        }
        return false
    }

    /** Show the detailed "How it works" modal */
    function showDetails() {
        showDetailedDisclaimer.value = true
    }

    /** User agrees to disclaimer */
    function acceptDisclaimer() {
        localStorage.setItem(DISCLAIMER_ACK_KEY, 'true')
        localStorage.setItem(DISCLAIMER_COUNT_KEY, '0')
        showSimpleDisclaimer.value = false
    }

    /** Close the detailed modal */
    function closeDetailedDisclaimer() {
        showDetailedDisclaimer.value = false
    }

    /** User declines disclaimer */
    function declineDisclaimer() {
        localStorage.removeItem(DISCLAIMER_ACK_KEY)
        showSimpleDisclaimer.value = false
        router.push('/home')
    }

    /** Increment usage counter */
    function incrementDisclaimerCount() {
        let count = parseInt(localStorage.getItem(DISCLAIMER_COUNT_KEY) || '0', 10)
        count++
        localStorage.setItem(DISCLAIMER_COUNT_KEY, count.toString())
    }

    return {
        showSimpleDisclaimer,
        showDetailedDisclaimer,
        maybeShowDisclaimer,
        showDetails,
        acceptDisclaimer,
        closeDetailedDisclaimer,
        declineDisclaimer,
        incrementDisclaimerCount
    }
}
