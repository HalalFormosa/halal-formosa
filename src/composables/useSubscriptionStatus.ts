import { computed, ref } from "vue";
import { Purchases } from "@revenuecat/purchases-capacitor";
import { Capacitor } from "@capacitor/core";
import { supabase, invokeFunction } from "@/plugins/supabaseClient";
import { withTimeout } from "@/plugins/RevenueCat";
import { isDeviceOnline } from "@/utils/connectivity";
import { isMemberSession } from "@/utils/guestAwareness";

const SUB_CACHE_KEY = "user_pro_status";
const REFRESH_TIMEOUT_MS = 6000;

// Initialize from cache if available to prevent UI flicker/ads on bad internet
const cachedStatus = localStorage.getItem(SUB_CACHE_KEY) === "true";
// Ads are ON by default in both Production and Development for non-pro/logged-out users.
// Set VITE_DISABLE_ADS=true in .env if you want to suppress ads during local dev work.
const disableDevAds = import.meta.env.DEV && (import.meta.env.VITE_DISABLE_ADS === "true" || import.meta.env.VITE_DISABLE_ADS === "1");
export const isDonor = ref(disableDevAds ? true : cachedStatus);
export const lastSyncedEntitlement = ref<string | null>(null);

// A paid business plan removes ads for the account that pays. It is not Pro: features stay behind isDonor.
// Two answers, either is enough: the server's (covers web and plans set by an admin or partnership) and
// RevenueCat's (knows about a purchase the moment it happens).
const ACCOUNT_PLAN_CACHE_KEY = "account_paid_plan";
const STORE_PLAN_CACHE_KEY = "rc_paid_plan";
const PAID_TIERS = ["bronze", "silver", "gold"];
export const accountHasPlan = ref(localStorage.getItem(ACCOUNT_PLAN_CACHE_KEY) === "true");
const storeHasPlan = ref(localStorage.getItem(STORE_PLAN_CACHE_KEY) === "true");
export const hasPaidPlan = computed(() => accountHasPlan.value || storeHasPlan.value);
export const isAdFree = computed(() => isDonor.value || hasPaidPlan.value);
let planGeneration = 0; // moves on sign-out, so a slow lookup can't bring the plan back

type PlanRow = { tier: string; status: string; expires_at: string | null };
const isLive = (p: PlanRow | null) => !!p && PAID_TIERS.includes(p.tier) && p.status === "active"
    && (!p.expires_at || Date.parse(p.expires_at) > Date.now());

/** A paid plan on this account: its own subscription, one on a business it owns, or a partnership. A failed read changes nothing. */
export async function refreshPaidPlan(userId: string) {
    const asked = planGeneration;
    const [own, owned, partnered] = await Promise.all([
        supabase.from("business_subscriptions").select("tier, status, expires_at").eq("user_id", userId).maybeSingle(),
        supabase.from("location_owners").select("location_id").eq("user_id", userId).eq("role", "owner"),
        supabase.from("partner_owners").select("partners(partner_tier)").eq("user_id", userId),
    ]);
    if (own.error || owned.error || partnered.error) return;
    const companies = (partnered.data ?? []) as unknown as { partners: { partner_tier: string | null } | null }[];
    let active = isLive(own.data as PlanRow | null)
        || companies.some(c => PAID_TIERS.includes(c.partners?.partner_tier ?? ""));
    const ids = ((owned.data ?? []) as { location_id: number }[]).map(o => o.location_id);
    if (!active && ids.length) {
        const plans = await supabase.from("location_plans").select("tier, status, expires_at").in("location_id", ids);
        if (plans.error) return;
        active = ((plans.data ?? []) as PlanRow[]).some(isLive);
    }
    if (asked !== planGeneration) return;
    accountHasPlan.value = active;
    localStorage.setItem(ACCOUNT_PLAN_CACHE_KEY, String(active));
}

/** Records what RevenueCat says about business plans. */
export function noteStoreEntitlements(active: Record<string, unknown>) {
    storeHasPlan.value = PAID_TIERS.some(tier => !!active[`business_${tier}`]);
    localStorage.setItem(STORE_PLAN_CACHE_KEY, String(storeHasPlan.value));
}

export function clearPaidPlan() {
    planGeneration++;
    accountHasPlan.value = false;
    storeHasPlan.value = false;
    localStorage.removeItem(ACCOUNT_PLAN_CACHE_KEY);
    localStorage.removeItem(STORE_PLAN_CACHE_KEY);
}

// RevenueCat's last known answer for "Halal Formosa Pro" (null = never checked on this device).
// Profile loads (user_profiles.donor_type) also write isDonor, and that row can lag behind a
// fresh purchase, so they must never downgrade a user RevenueCat already says is Pro.
const RC_PRO_CACHE_KEY = "rc_pro_active";
export const rcProActive = ref<boolean | null>(
    localStorage.getItem(RC_PRO_CACHE_KEY) === "true" ? true : null
);

const PRO_DONOR_TYPES = ["pro", "supporter", "founding supporter", "developer", "contributor"];

/** Pro access = the profile's donor tier OR an active RevenueCat entitlement. */
export function resolveIsDonor(donorType: string): boolean {
    return PRO_DONOR_TYPES.includes(donorType.toLowerCase()) || rcProActive.value === true;
}

export function clearRcProActive() {
    rcProActive.value = null;
    localStorage.removeItem(RC_PRO_CACHE_KEY);
}

export async function refreshSubscriptionStatus(options?: {
    syncToServer?: boolean;
}) {
    if (!Capacitor.isNativePlatform()) {
        console.log("⏭️ [Sub] Not native platform, skipping");
        return;
    }

    // Already offline — don't bother RevenueCat, just keep the cached entitlement.
    if (!isDeviceOnline()) {
        console.warn("📴 [Sub] Device offline, keeping cached Pro status:", isDonor.value);
        return;
    }

    try {
        console.log("🔄 [Sub] Fetching RevenueCat customer info...");

        const { customerInfo } = await withTimeout(
            Purchases.getCustomerInfo(),
            REFRESH_TIMEOUT_MS,
            'RevenueCat getCustomerInfo'
        );

        const hasPro = Boolean(
            customerInfo.entitlements.active["Halal Formosa Pro"]
        );

        noteStoreEntitlements(customerInfo.entitlements.active);

        // ✅ Update ref and cache
        isDonor.value = hasPro;
        localStorage.setItem(SUB_CACHE_KEY, String(hasPro));
        rcProActive.value = hasPro;
        localStorage.setItem(RC_PRO_CACHE_KEY, String(hasPro));

        console.log("⭐ [Sub] Pro entitlement =", hasPro);

        /* ---------------------------------------------
         * Optional backend sync
         * --------------------------------------------- */
        // The server copy of Pro status is per member: sync-subscription refuses a guest
        // (anonymous scan session), so a guest only keeps the on-device answer above.
        const syncAllowed = options?.syncToServer
            && isMemberSession((await supabase.auth.getSession()).data.session);

        if (syncAllowed) {
            console.log("🚀 [Sub] Calling sync-subscription Edge Function");

            // Not supabase.functions.invoke: the main client adds headers this function's CORS list
            // refuses, so the browser dropped every call after the preflight.
            const { data, error } = await invokeFunction("sync-subscription", { body: { customerInfo } })

            if (error) {
                console.error("❌ [Sub] sync-subscription failed", error)
                throw error
            }

            console.log("✅ [Sub] sync-subscription success")
            return data

        } else {
            console.log("⏭️ [Sub] syncToServer disabled, skipping backend sync");
        }

    } catch (err) {
        console.error("❌ [Sub] refreshSubscriptionStatus failed:", err);
        // 🛡️ IMPORTANT: Don't set isDonor to false on network error.
        // Keep the last known status (cachedStatus) to allow offline/poor-internet access.
    }
}
