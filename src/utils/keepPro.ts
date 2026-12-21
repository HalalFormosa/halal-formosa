/**
 * Pro can be bought without an account (app stores expect that for things like ad removal). The
 * purchase then only lives on this phone, so ask the buyer to sign in, and move it over when they do.
 */
import { alertController } from '@ionic/vue'
import { Purchases } from '@revenuecat/purchases-capacitor'
import { supabase } from '@/plugins/supabaseClient'
import { isMemberSession } from '@/utils/guestAwareness'

const FLAG = 'pro_bought_signed_out'

async function signedIn() {
    return isMemberSession((await supabase.auth.getSession()).data.session)
}

export async function offerSignInToKeepPro(): Promise<void> {
    if (await signedIn()) return
    localStorage.setItem(FLAG, '1')
    const { default: router } = await import('@/router')
    const { i18n } = await import('@/i18n')
    const t = i18n.global.t
    const alert = await alertController.create({
        header: t('profile.pro.keepTitle'),
        message: t('profile.pro.keepBody'),
        buttons: [
            { text: t('profile.pro.keepNotNow'), role: 'cancel' },
            {
                text: t('profile.pro.keepSignIn'),
                handler: () => { void router.push({ path: '/login', query: { redirect: router.currentRoute.value.fullPath } }) },
            },
        ],
    })
    await alert.present()
}

/**
 * Call after RevenueCat knows the account. A new account picks the purchase up by itself, an older
 * one needs a restore. Resolves true when a restore ran.
 */
export async function claimSignedOutPro(): Promise<boolean> {
    if (!localStorage.getItem(FLAG) || !(await signedIn())) return false
    try {
        await Purchases.restorePurchases()
    } catch (err) {
        console.warn('[RC] Could not move the purchase to this account yet:', err)
        return false
    }
    localStorage.removeItem(FLAG)
    return true
}
