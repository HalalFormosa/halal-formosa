// Must stay first: records this install's first open before anything writes to localStorage.
import { claimSignedOutPro } from '@/utils/keepPro'
import '@/utils/firstOpen'
import { createApp } from 'vue'
import { IonicVue } from '@ionic/vue'
import App from './App.vue'
import router from './router'

import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { Keyboard, KeyboardResize } from '@capacitor/keyboard'
import { Browser } from '@capacitor/browser'
import { supabase, readStoredSession, recoverUnexpectedSignOut, takeAuthDiagnostics } from '@/plugins/supabaseClient'
import { getMyPrivateProfile } from '@/services/PrivateProfileService'
import { isDeviceOnline, onConnectivityRestored } from '@/utils/connectivity'
import { completeAuthCallback } from '@/services/authCallback'
import { holdSignInUntil } from '@/composables/useSignInProgress'
import { initLevelPlay } from '@/lib/levelplay'
import { i18n, initialLocaleReady, loadLaterMessages, savedLocale } from '@/i18n'
import '@ionic/vue/css/core.css'
import '@ionic/vue/css/normalize.css'
import '@ionic/vue/css/structure.css'
import '@ionic/vue/css/typography.css'
import '@ionic/vue/css/padding.css'
import '@ionic/vue/css/float-elements.css'
import '@ionic/vue/css/text-alignment.css'
import '@ionic/vue/css/text-transformation.css'
import '@ionic/vue/css/flex-utils.css'
import '@ionic/vue/css/display.css'
import '@ionic/vue/css/palettes/dark.class.css'

import './theme/variables.css'

import { scheduleBannerUpdate } from '@/plugins/admob'
import { initSafeArea } from "@/plugins/safeArea";
import { initRevenueCat } from '@/plugins/RevenueCat';
import { Purchases } from '@revenuecat/purchases-capacitor';
import { syncScanMethodWidget, syncScanWidget } from '@/composables/useWidgetSync';
import { defaultScanMethod } from '@/composables/useDefaultScanMethod';

// ✅ unified user profile composable
import {
    loadDonorFromCache,
    loadUserRoleFromCache,
    loadPublicLeaderboardFromCache,
    loadNearbyPromptsFromCache,
    loadUserProfile,
    currentUser, resetUserProfileState,
    applyGuestProfileState, reloadMemberProfile, profileLoaded, guestUser
} from "@/composables/userProfile"
import {
    authSetupFor, isMemberUser, profileLoadOnMemberSignIn, pushExternalId, redirectToLoginOnSignOut, revenueCatAppUserId
} from '@/utils/guestAwareness'
import { isGuestUser } from '@/services/GuestScanService'

import { loadCountriesFromCache } from "@/composables/useCountries"
import OneSignal from 'onesignal-cordova-plugin';
import { installClientErrorReporting } from '@/plugins/clientErrorReporting';
import { buildScreenView, screenPattern } from '@/utils/screenView';
import { ActivityLogService } from '@/services/ActivityLogService'
import { refreshSubscriptionStatus, isDonor } from "@/composables/useSubscriptionStatus";
import { deepLinkToPath } from '@/utils/urlHost';
import { hideSplash } from '@/utils/splash';
import { installChunkReload } from '@/utils/chunkReload';

// PWA Elements (the web camera / action-sheet UI behind @capacitor/camera in a
// browser) are registered after the first paint instead of at startup: nothing
// on the first screen uses them, and the loader is ~16 KB of startup JS.
function loadPwaElements() {
    import('@ionic/pwa-elements/loader')
        .then(({ defineCustomElements }) => defineCustomElements(window))
        .catch((e) => console.warn('[PWA Elements] load failed:', e))
}

// ✅ Init safe areas & system bars
if (Capacitor.isNativePlatform()) {
    try {
        initSafeArea()
    } catch (e) {
        console.warn('[SafeArea] init skipped:', e)
    }
}

/* Native-only setup */
if (Capacitor.isNativePlatform()) {
    Keyboard.setResizeMode({ mode: 'body' as KeyboardResize })
    Keyboard.setScroll({ isDisabled: false })
    Keyboard.addListener('keyboardWillShow', () => document.body.classList.add('keyboard-visible'))
    Keyboard.addListener('keyboardWillHide', () => document.body.classList.remove('keyboard-visible'))
    // Defensive reset for a launch-timing edge case: if the OS still has the
    // previous app's IME (e.g. the launcher's search box) open when this
    // Activity's window first attaches, the very first WindowInsets callback
    // can report a keyboard height even though nothing in THIS app ever
    // requested one — leaving the resized 'body' stuck reserving space for a
    // keyboard that visually never appears. No-ops harmlessly if no keyboard
    // is actually showing.
    Keyboard.hide().catch(() => { /* no keyboard open — nothing to do */ })
    initLevelPlay().catch((e) => console.warn('LevelPlay init skipped/failed:', e))
}

// Set initial RTL direction
const initialLang = savedLocale()
document.documentElement.dir = ['ar', 'ur'].includes(initialLang) ? 'rtl' : 'ltr'

/* Create app */
const app = createApp(App).use(IonicVue).use(router).use(i18n)

// Reload once when a new deploy has removed the chunks this tab still references
installChunkReload(router)

// Report uncaught errors (Vue, window, unhandled rejections) as client_error events
installClientErrorReporting(app, () => screenPattern(router.currentRoute.value))

// AdMob refresh after route changes
router.afterEach(() => scheduleBannerUpdate())

// One screen_view per page change, from the route pattern (never the concrete URL)
router.afterEach((to, from, failure) => {
    if (failure) return
    const detail = buildScreenView(to, from)
    if (detail) ActivityLogService.log('screen_view', detail)
})

// 1. Load from cache first → no flicker
loadCountriesFromCache()

/* Android hardware back button handling */
if (Capacitor.isNativePlatform()) {
    // Ionic already closes the top overlay, or else goes back one page. The plugin only sends the
    // press on to Ionic while a listener exists; going back here as well would skip a page.
    CapacitorApp.addListener('backButton', () => {});

    // Runs after Ionic's own handlers (and not at all when an overlay took the press)
    document.addEventListener('ionBackButton', (ev) => {
        (ev as CustomEvent<{ register: (priority: number, handler: () => void) => void }>).detail.register(-1, () => {
            // 🚪 Home → exit app
            if (router.currentRoute.value.path === '/home') CapacitorApp.exitApp();
        });
    });
}



/* Native: refresh on resume */
if (Capacitor.isNativePlatform()) {
    CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;

        const startedAt = Date.now();

        // Defensive reset, same reasoning as the startup call above — but this
        // is the one that actually matters for launchMode="singleTask": tapping
        // the app icon from the launcher's own search (which has its own IME
        // open) resumes the EXISTING backgrounded Activity rather than cold-
        // launching a new one, so the startup-only call never re-fires here.
        // If that leftover IME state left the WebView's 'body' resize stuck
        // reserving keyboard-height space, this clears it on every resume.
        //
        // One call isn't enough: the OS's own stale "keyboard visible" insets
        // signal from the previous app can settle a beat AFTER we resume and
        // re-fire the native resize shrink right after our reset undoes it —
        // a straight timing race a single fire-and-forget call can lose.
        // Retrying over ~1s "wins" that race regardless of exactly when the
        // stale signal finishes clearing.
        for (const delay of [0, 150, 400, 800]) {
            setTimeout(() => {
                Keyboard.hide().catch(() => { /* no keyboard open — nothing to do */ })
            }, delay)
        }

        scheduleBannerUpdate();

        supabase.auth
            .getSession()
            .then(({ data, error }) => {
                const elapsed = Date.now() - startedAt;

                if (error) {
                    console.warn('[Resume] getSession error after', elapsed, 'ms:', error);
                    return;
                }

                const session = data?.session;
                if (!session?.user) return;

                console.info('[Resume] Session restored for', session.user.id, 'after', elapsed, 'ms');

                // A guest has no member profile to refresh
                if (!isMemberUser(session.user)) {
                    applyGuestProfileState(session.user);
                    return;
                }

                currentUser.value = session.user;

                // ⛔ do NOT await — just react if it fails
                loadUserProfile(session.user.id)
                    .catch((e) => {
                        console.warn('[Resume] loadUserProfile failed:', e);
                    });
            })
            .catch((e) => {
                console.error('[Resume] getSession threw:', e);
            });
    });
}

// ✅ Restore session once on boot (non-blocking)
supabase.auth.getSession().then(({ data }) => {
    const session = data.session;
    if (session?.user && !isMemberUser(session.user)) {
        applyGuestProfileState(session.user);
    } else if (session?.user) {
        currentUser.value = session.user;
        loadDonorFromCache(session.user.id);
        loadUserRoleFromCache(session.user.id);
        loadPublicLeaderboardFromCache(session.user.id);
        loadNearbyPromptsFromCache(session.user.id);
        // loadUserProfile and refreshSubscriptionStatus are moved to bootstrap
    } else if (isDeviceOnline()) {
        // Only trust an empty session as a real "logged out" when we're online AND
        // nothing is saved — a transient refresh failure returns an empty session but
        // leaves the saved login intact, and that user is still logged in.
        readStoredSession().then((stored) => {
            if (stored?.user) {
                console.warn('[Auth] getSession empty but a saved login exists — keeping user logged in');
                if (isGuestUser(stored.user)) applyGuestProfileState(stored.user);
                else currentUser.value = stored.user;
                return;
            }
            currentUser.value = null;
            resetUserProfileState();
        });
    }
});

let isOneSignalInitialized = false;

async function syncOneSignalUser(user: any) {
    if (!Capacitor.isNativePlatform() || !isOneSignalInitialized) return;
    // A guest is never logged in to OneSignal (push lists are for members)
    if (user && !pushExternalId(user)) return;
    if (user) {
        try {
            console.log('🔑 Logging in to OneSignal with External ID:', user.id);
            OneSignal.login(user.id);

            // 1. Fetch profile and role data in parallel
            let profile: any = null;
            let roleData: any = null;
            try {
                const [profileResult, roleResult, privateProfile] = await Promise.all([
                    supabase
                        .from('user_profiles')
                        .select('display_name, donor_type')
                        .eq('id', user.id)
                        .maybeSingle(),
                    supabase
                        .from('user_roles')
                        .select('role')
                        .eq('user_id', user.id)
                        .maybeSingle(),
                    getMyPrivateProfile()
                ]);
                profile = { ...(profileResult.data ?? {}), phone: privateProfile?.phone ?? null };
                roleData = roleResult.data;
            } catch (err) {
                console.warn('⚠️ Failed to fetch profile/role info from database:', err);
            }

            // 2. Fetch Pro subscriber status from RevenueCat if not already Pro in database
            let isPro = profile?.donor_type === 'Pro' || profile?.donor_type === 'Developer';
            if (!isPro) {
                try {
                    const { customerInfo } = await Purchases.getCustomerInfo();
                    isPro = Boolean(customerInfo.entitlements.active["Halal Formosa Pro"]);
                } catch (err) {
                    console.warn('Failed to fetch RevenueCat customerInfo for OneSignal:', err);
                    isPro = isDonor.value; // Fallback to cached state
                }
            }

            // 3. Gather all tags into a single unified object
            const tags: Record<string, string> = {
                user_id: user.id,
                role: roleData?.role || 'user',
                pro_subscriber: isPro ? 'true' : 'false'
            };

            // Format user phone if available
            const rawPhone = user.phone || profile?.phone || '';
            let formattedPhone = '';
            if (rawPhone && rawPhone.trim()) {
                let cleanPhone = rawPhone.trim();
                if (!cleanPhone.startsWith('+')) {
                    if (cleanPhone.startsWith('09') && cleanPhone.length === 10) {
                        cleanPhone = '+886' + cleanPhone.slice(1);
                    } else if (cleanPhone.startsWith('9') && cleanPhone.length === 9) {
                        cleanPhone = '+886' + cleanPhone;
                    }
                }
                if (cleanPhone.startsWith('+')) {
                    formattedPhone = cleanPhone;
                    tags.phone = cleanPhone; // Fallback data tag for phone
                }
            }

            // 4. Send all tags in ONE batch call to prevent native SDK race conditions
            try {
                console.log('🏷️ Sending unified tags to OneSignal:', tags);
                OneSignal.User.addTags(tags);
            } catch (err) {
                console.error('❌ Failed to send tags to OneSignal:', err);
            }

            // 5. Sync user email (if valid)
            try {
                if (user.email && user.email.trim()) {
                    console.log('📧 Adding email to OneSignal:', user.email);
                    OneSignal.User.addEmail(user.email.trim());
                }
            } catch (err) {
                console.error('❌ Failed to add email in OneSignal:', err);
            }

            // 6. Sync SMS channel subscription
            if (formattedPhone) {
                try {
                    console.log('📱 Adding SMS phone to OneSignal:', formattedPhone);
                    if (typeof (OneSignal.User as any).addSms === 'function') {
                        OneSignal.User.addSms(formattedPhone);
                    } else if (typeof (OneSignal.User as any).addSMS === 'function') {
                        (OneSignal.User as any).addSMS(formattedPhone);
                    }
                } catch (err) {
                    console.error('❌ Failed to add phone in OneSignal:', err);
                }
            }

            // 8. Sync display name alias
            try {
                const displayName = profile?.display_name || user.user_metadata?.display_name || user.user_metadata?.full_name || '';
                if (displayName && displayName.trim()) {
                    const cleanDisplayName = displayName.trim().slice(0, 128);
                    console.log('🏷️ Adding alias display_name:', cleanDisplayName);
                    OneSignal.User.addAlias('display_name', cleanDisplayName);
                }
            } catch (err) {
                console.error('❌ Failed to add display_name alias in OneSignal:', err);
            }

        } catch (err) {
            console.error('❌ Failed to sync user details to OneSignal:', err);
        }
    } else {
        try {
            console.log('🔑 Logging out of OneSignal');
            OneSignal.logout();
        } catch (err) {
            console.warn('⚠️ OneSignal logout failed:', err);
        }
    }
}

async function syncRevenueCatUser(user: any) {
    if (!Capacitor.isNativePlatform()) return;
    // A guest stays an anonymous RevenueCat customer: no attributes, no profile reads
    if (user && !revenueCatAppUserId(user)) return;
    if (user) {
        try {
            console.log('💎 Syncing subscriber attributes to RevenueCat for user:', user.id);

            // 1. Fetch profile and role data in parallel
            let profile: any = null;
            let roleData: any = null;
            try {
                const [profileResult, roleResult, privateProfile] = await Promise.all([
                    supabase
                        .from('user_profiles')
                        .select('display_name')
                        .eq('id', user.id)
                        .maybeSingle(),
                    supabase
                        .from('user_roles')
                        .select('role')
                        .eq('user_id', user.id)
                        .maybeSingle(),
                    getMyPrivateProfile()
                ]);
                profile = { ...(profileResult.data ?? {}), phone: privateProfile?.phone ?? null };
                roleData = roleResult.data;
            } catch (err) {
                console.warn('⚠️ Failed to fetch profile/role info for RevenueCat:', err);
            }

            // 2. Set Email
            if (user.email && user.email.trim()) {
                await Purchases.setEmail({ email: user.email.trim() });
            }

            // 3. Set Display Name
            const displayName = profile?.display_name || user.user_metadata?.display_name || user.user_metadata?.full_name || '';
            if (displayName && displayName.trim()) {
                await Purchases.setDisplayName({ displayName: displayName.trim().slice(0, 128) });
            }

            // 4. Set Phone Number
            const rawPhone = user.phone || profile?.phone || '';
            if (rawPhone && rawPhone.trim()) {
                let cleanPhone = rawPhone.trim();
                if (!cleanPhone.startsWith('+')) {
                    if (cleanPhone.startsWith('09') && cleanPhone.length === 10) {
                        cleanPhone = '+886' + cleanPhone.slice(1);
                    } else if (cleanPhone.startsWith('9') && cleanPhone.length === 9) {
                        cleanPhone = '+886' + cleanPhone;
                    }
                }
                if (cleanPhone.startsWith('+')) {
                    await Purchases.setPhoneNumber({ phoneNumber: cleanPhone });
                }
            }

            // 5. Set Custom Attributes
            const role = roleData?.role || 'user';
            await Purchases.setAttributes({ role: role });

            // 6. Set OneSignal IDs if OneSignal is initialized
            if (isOneSignalInitialized) {
                try {
                    const onesignalUserID = await OneSignal.User.getOnesignalId();
                    if (onesignalUserID) {
                        await Purchases.setOnesignalUserID({ onesignalUserID });
                        console.log('💎 Linked OneSignal User ID to RevenueCat:', onesignalUserID);
                    }
                    const pushSubscriptionId = await OneSignal.User.pushSubscription.getIdAsync();
                    if (pushSubscriptionId) {
                        await Purchases.setOnesignalID({ onesignalID: pushSubscriptionId });
                        console.log('💎 Linked OneSignal Push ID to RevenueCat:', pushSubscriptionId);
                    }
                } catch (err) {
                    console.warn('⚠️ Failed to link OneSignal IDs to RevenueCat:', err);
                }
            }

            // 7. Force attributes synchronization to the backend
            try {
                await Purchases.syncAttributesAndOfferingsIfNeeded();
                console.log('💎 Forced synchronization of RevenueCat attributes');
            } catch (err) {
                console.warn('⚠️ Failed to force sync RevenueCat attributes:', err);
            }

            console.log('✅ RevenueCat subscriber attributes synced successfully');
        } catch (err) {
            console.error('❌ Failed to sync subscriber attributes to RevenueCat:', err);
        }
    }
}

async function handleSignedOut() {
    // A sign-out the user didn't ask for and the server didn't force (e.g. the library dropped
    // the session) is undone by restoring the last good session.
    const outcome = await recoverUnexpectedSignOut()
    if (outcome === 'recovered') {
        console.warn('♻️ [Auth] Unexpected SIGNED_OUT recovered — user stays logged in')
        return
    }
    if (outcome === 'offline') {
        console.warn('📴 [Auth] Unexpected SIGNED_OUT while offline — keeping user logged in until connection returns')
        onConnectivityRestored(() => {
            setTimeout(async () => {
                try {
                    const { data } = await supabase.auth.getSession()
                    if (data.session?.user) return
                } catch { /* fall through to recovery */ }
                void handleSignedOut()
            }, 0)
        })
        return
    }
    console.warn(`🚪 [Auth] Signing out (${outcome})`)
    // Read before the reset clears it: a dropped guest session leaves a visitor, not a logged-out member
    const droppedUser = currentUser.value ?? guestUser.value
    try { await Purchases.logOut() } catch { /* empty */ }
    syncOneSignalUser(null).catch(console.warn)
    resetUserProfileState()
    currentUser.value = null
    syncScanWidget({ loggedIn: false }).catch(() => {})
    // A visitor (dropped guest) is never bounced to the sign-in page
    if (redirectToLoginOnSignOut(droppedUser)) router.replace('/login')
}

// ✅ Auth events (still needed for sign-in/out within app)
supabase.auth.onAuthStateChange(async (event, session) => {
    console.log(`🔔 [Auth] Event: ${event}`, session?.user?.id);
    if (event === 'SIGNED_OUT') {
        // supabase-js fires SIGNED_OUT not just on an explicit logout, but also
        // when a background token-refresh attempt fails outright — which is
        // exactly what happens on a cold launch offline with an expired access
        // token. That's a connectivity problem, not a real logout, so don't
        // wipe the session or bounce to /login for it; just wait for a real
        // connection to retry the refresh.
        if (!isDeviceOnline()) {
            console.warn('📴 [Auth] SIGNED_OUT while offline — likely a failed token refresh, ignoring');
            // The library has already dropped the saved session, so once the connection is
            // back, restore it (or log out for real if it can't be restored).
            onConnectivityRestored(() => {
                setTimeout(() => {
                    readStoredSession().then((stored) => { if (!stored) void handleSignedOut() })
                }, 0)
            });
            return;
        }
        // Don't call supabase from inside this callback (auth-js holds its lock while
        // notifying), so decide on the next tick whether this is a real logout.
        setTimeout(() => { void handleSignedOut() }, 0)
        return
    }

    // Decide before currentUser changes: a guest who links Google/email keeps the same id but is
    // no longer anonymous, which must run the full member setup below.
    const previousUser = currentUser.value ?? guestUser.value
    const setup = authSetupFor(event, previousUser, session?.user)

    // currentUser is the signed-in member only; a guest is kept in guestUser (see userProfile.ts)
    if (session?.user && isMemberUser(session.user)) {
        currentUser.value = session.user
        guestUser.value = null
        syncScanWidget({ loggedIn: true }).catch(() => {})
    }

    // 👤 Guest (anonymous scan session): not a member. No profile, RevenueCat, push, referral code
    // or redirect; the profile counts as loaded so route guards never wait on it.
    if (setup === 'guest' && session?.user) {
        applyGuestProfileState(session.user)
        return
    }

    if (setup === 'member' && session?.user) {
        // ✅ always set immediately
        currentUser.value = session.user

        // Coming from a guest session the profile state is the empty guest one: load the real
        // profile (resets profileLoaded first so the wizard redirect waits for it). A fresh sign-in
        // (nobody signed in before, e.g. after a guest session was dropped) also loads it, so
        // profileLoaded always ends true for a member. Deferred a tick: auth-js holds its lock while
        // notifying, so no supabase call from inside this callback.
        const profileLoad = profileLoadOnMemberSignIn(previousUser, session.user)
        if (profileLoad !== 'none') {
            const signedIn = session.user
            profileLoaded.value = false
            setTimeout(() => {
                const load = profileLoad === 'upgrade' ? reloadMemberProfile(signedIn) : loadUserProfile(signedIn.id)
                load.catch((e) => console.warn('[Auth] profile load after sign-in failed', e))
            }, 0)
        }

        // ✅ redirect IMMEDIATELY (don’t wait for RevenueCat/network)
        if (['/login', '/signup'].includes(router.currentRoute.value.path)) {
            const rawRedirect = router.currentRoute.value.query.redirect
            holdSignInUntil(router.replace(
                typeof rawRedirect === 'string' && rawRedirect.trim()
                    ? rawRedirect
                    : '/profile'
            ))
        }

        // ✅ do the rest AFTER redirect (non-blocking)
        Promise.resolve().then(async () => {
            try {
                loadDonorFromCache(session.user.id)
                loadUserRoleFromCache(session.user.id)
                loadPublicLeaderboardFromCache(session.user.id)
                loadNearbyPromptsFromCache(session.user.id)
            } catch (e) {
                console.warn('[Post-login cache] failed', e)
            }
        })

        // Native plugins: never block
        const rcUserId = revenueCatAppUserId(session.user)
        if (Capacitor.isNativePlatform() && rcUserId) {
            Purchases.logIn({ appUserID: rcUserId })
                // Pro bought before signing in moves to this account, then the server records it
                .then(async () => { if (await claimSignedOutPro()) await refreshSubscriptionStatus({ syncToServer: true }) })
                .then(() => syncRevenueCatUser(session.user))
                .catch(console.warn);
            refreshSubscriptionStatus({ syncToServer: true }).catch(console.warn)
            syncOneSignalUser(session.user).catch(console.warn)
        }

        // Report any sign-outs that happened without the user asking (reason + outcome) so we can
        // see what is still logging people out. Deferred so it never blocks the login.
        setTimeout(() => {
            takeAuthDiagnostics()
                .then((entries) => entries.forEach((e) => ActivityLogService.log('auth_unexpected_signout', e)))
                .catch(() => { /* diagnostics are best effort */ })
        }, 3000)

        // 🎟️ Idempotent — returns the existing code if one was already generated.
        supabase.rpc('generate_referral_code_for_user').then(undefined, (e: any) => console.warn('⚠️ Referral code generation failed:', e));
    }
})


let lastHandledUrl: string | null = null;

/* 🧩 OneSignal v5 Initialization (Capacitor Native + Vue) */
document.addEventListener('deviceready', async () => {
    try {
        // Enable verbose logs (disable in production)
        OneSignal.Debug.setLogLevel(6);

        // Initialize your OneSignal App ID
        await OneSignal.initialize(import.meta.env.VITE_ONESIGNAL_APP_ID);

        isOneSignalInitialized = true;
        console.log('✅ OneSignal v5 initialized');

        // Wait for OneSignal to finish setting up the push service
        const deviceState = await OneSignal.User.pushSubscription.getIdAsync();
        console.log('📱 OneSignal Player ID:', deviceState);

        // Prompt for permission if needed
        const hasPermission = await OneSignal.Notifications.hasPermission();
        if (!hasPermission) {
            const accepted = await OneSignal.Notifications.requestPermission(false);
            console.log('🔔 User accepted notifications:', accepted);
            ActivityLogService.log('permission_result', { permission: 'push', status: accepted ? 'granted' : 'denied', source: 'app_launch' });
        }

        // 🧭 Handle incoming push when tapped/opened
        OneSignal.Notifications.addEventListener('click', (event: any) => {
            console.log('📬 [OneSignal] Notification opened:', JSON.stringify(event, null, 2));

            const link =
                event?.notification?.additionalData?.link ||
                event?.notification?.url ||
                event?.notification?.launchURL;

            if (link) {
                handleDeepLink(link);
            }
        });

        // 🏷️ Tag the logged-in user for targeting
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
            await syncOneSignalUser(user);
            await syncRevenueCatUser(user);
        }
    } catch (err) {
        console.warn('⚠️ OneSignal init failed:', err);
    }
});

// 🎟️ Referral deep link (e.g. halalformosa.com/signup?ref=HF7K2M or
// myapp://signup?ref=HF7K2M) — stashed so the onboarding wizard can pre-fill
// the referral-code step even though the account may not exist yet at the
// moment the link is opened.
const REFERRAL_STORAGE_KEY = 'hf_pending_referral_code';
function captureReferralCodeFromUrl(url: string) {
    const match = url.match(/[?&]ref=([^&#]+)/i);
    if (match) {
        try {
            localStorage.setItem(REFERRAL_STORAGE_KEY, decodeURIComponent(match[1]).toUpperCase());
        } catch (err) {
            console.warn('⚠️ Failed to store pending referral code:', err);
        }
    }
}

// 🔗 Unified Deep Link Handler
const handleDeepLink = async (url: string, isColdBoot = false) => {
    if (!url) return;
    console.log(`🌐 [DeepLink] ${isColdBoot ? 'Cold Boot' : 'Open'}:`, url);

    lastHandledUrl = url;
    captureReferralCodeFromUrl(url);

    try {
        const path = deepLinkToPath(url);

        // myapp://callback is not a page: pushing it would move the app off /login before
        // SIGNED_IN can redirect from there.
        if (path && path !== '/' && !url.startsWith('myapp://callback')) {
            await router.isReady();
            console.log('➡️ [DeepLink] Navigating to:', path);
            if (isColdBoot) {
                router.replace(path);
            } else {
                router.push(path);
            }
        }

        // Handle OAuth callback
        if (url.startsWith('myapp://callback') || url.includes('/callback')) {
            // Not awaited: the in-app browser must close while the sign-in runs.
            completeAuthCallback(url, router);

            if (Capacitor.isNativePlatform()) {
                Browser.close().catch(e => console.warn('Failed to close browser:', e));
            }
        }
    } catch (err) {
        console.warn('⚠️ [DeepLink] Invalid URL:', url, err);
    }
};

// 🔗 Handle OS-level deep link (when app is already running)
CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    handleDeepLink(url);
});

// 🚀 Start verification and handle Cold Boot
async function bootstrap() {
    // Widgets placed before 2.1.1 have never been told the remembered scan method.
    syncScanMethodWidget(defaultScanMethod.value).catch(() => {})

    // Check if app was launched by a URL (Cold Boot)
    CapacitorApp.getLaunchUrl().then((launchData) => {
        if (launchData?.url) {
            handleDeepLink(launchData.url, true);
        }
    });

    // Mount the app IMMEDIATELY so the user sees the UI even if plugins are slow.
    // Wait only for the router and the saved language's messages (a local chunk,
    // a few ms), so the first paint is already in the user's language.
    Promise.all([router.isReady(), initialLocaleReady]).then(() => {
        app.mount('#app');
        scheduleBannerUpdate();
        hideSplash();
        // After the first frame is on screen
        requestAnimationFrame(() => setTimeout(loadPwaElements, 0));
        // The rest of the text, once Home has settled (another page opened sooner loads it itself)
        setTimeout(() => { void loadLaterMessages() }, 2000);
    });

    // 2️⃣ Background initialization (Native Plugins & Heavy Data)
    try {
        // We use a slight timeout on getSession to prevent complete freeze if auth lock hangs
        // (e.g. it tries to refresh an expired access token over a dead connection).
        const TIMED_OUT = Symbol('timed-out');
        const sessionPromise = supabase.auth.getSession();
        const timeoutPromise = new Promise<typeof TIMED_OUT>((resolve) => setTimeout(() => resolve(TIMED_OUT), 2000));

        const raced = await Promise.race([sessionPromise, timeoutPromise]);

        const applySession = (session: any) => {
            // 👤 Guest: no member profile, RevenueCat stays anonymous, no referral code
            if (!isMemberUser(session.user)) {
                applyGuestProfileState(session.user);
                if (Capacitor.isNativePlatform()) {
                    initRevenueCat()
                        .then(() => refreshSubscriptionStatus())
                        .catch(e => console.warn('Anon RevenueCat init failed:', e));
                }
                return;
            }

            currentUser.value = session.user;
            loadDonorFromCache(session.user.id);
            loadUserRoleFromCache(session.user.id);
            loadPublicLeaderboardFromCache(session.user.id);
            loadNearbyPromptsFromCache(session.user.id);
            loadUserProfile(session.user.id).catch(e => console.error("Profile load failed", e));

            if (Capacitor.isNativePlatform()) {
                initRevenueCat(session.user.id)
                    .then(() => refreshSubscriptionStatus({ syncToServer: true }))
                    .catch(e => console.warn('RevenueCat/Sub init failed:', e));
            }

            // 🎟️ Idempotent — returns the existing code if one was already generated.
            supabase.rpc('generate_referral_code_for_user').then(undefined, (e: any) => console.warn('⚠️ Referral code generation failed:', e));
        };

        if (raced === TIMED_OUT) {
            // The timeout fired first — this is most likely a hung token refresh
            // on a dead connection, not a real "logged out" state. Don't wipe
            // currentUser (that would force a real logout UI); just let the
            // original call resolve whenever it can and apply it then.
            console.warn('[Bootstrap] getSession timed out (likely offline) — deferring identity resolution');
            sessionPromise.then(({ data }) => {
                if (data.session?.user) applySession(data.session);
            }).catch(e => console.warn('[Bootstrap] Deferred getSession failed:', e));
            return;
        }

        const { data: { session } } = raced;

        if (session?.user) {
            applySession(session);
        } else {
            // Fast offline failure (e.g. immediate Failed to fetch) resolves before TIMED_OUT
            // with session=null; keep the user logged in if a stored session still exists.
            const stored = await readStoredSession();
            if (stored?.user) {
                console.warn('[Bootstrap] getSession empty but a saved login exists — keeping user logged in');
                applySession({ user: stored.user } as any);
            } else {
                currentUser.value = null;
                resetUserProfileState();
                if (Capacitor.isNativePlatform()) {
                    // Anonymous initialization & subscription status verification
                    initRevenueCat()
                        .then(() => refreshSubscriptionStatus())
                        .catch(e => console.warn('Anon RevenueCat init failed:', e));
                }
            }
        }
    } catch (err) {
        console.error('Bootstrap error:', err);
    }
}

bootstrap();