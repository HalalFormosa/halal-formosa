import { createRouter, createWebHistory } from '@ionic/vue-router';
import { RouteRecordRaw } from 'vue-router';
import { supabase, readStoredSession } from '@/plugins/supabaseClient';
import { performBotChecks } from '@/utils/botShield';
import { Capacitor } from '@capacitor/core';
import { canManageLocation } from '@/composables/useStoreAccess';
import { toastController } from '@ionic/vue';
import { i18n, loadLaterMessages } from '@/i18n';
import { resolveGuestScanAccess } from '@/router/guestScanGuard';
import { rememberEventId } from '@/utils/eventLink';
import { EventsService } from '@/services/EventsService';
import { guestBlockedFromRoute, guestMainScanRedirect, needsProfileSetup } from '@/utils/guestAwareness';
import { isGuestUser } from '@/services/GuestScanService';

const isIos = Capacitor.getPlatform() === 'ios';
// LevelPlay mediation (ironSource, with AdMob wired in as one of its mediated
// networks) serves every banner placement — see src/plugins/admob.ts.
const getLevelPlayAdId = (iosId: string, androidId: string) => isIos ? iosId : androidId;


import {
    isAdmin,
    isContributor,
    isProfileComplete,
    profileLoaded,
    profileSkipped,
    currentUser
} from '@/composables/userProfile'


// Preload SearchView in the background
import SearchView from '@/views/search/SearchView.vue';
import ExploreView from '@/views/explore/ExploreView.vue';
import { requestYearlySurveyFlow } from '@/composables/useYearlySurvey';
import { defaultScanMethod } from '@/composables/useDefaultScanMethod';
import { isLiveVerdictSupported } from '@/utils/liveScanPlatform';

const ALLOWED_WHEN_PROFILE_INCOMPLETE = [
    '/profile',
    '/profile/edit',
    '/logout',
    '/legal',
    '/credits'
]

const routes: Array<RouteRecordRaw> = [
    {
        path: '/',
        component: () => import('@/views/MainView.vue'),
        children: [
            { path: '', redirect: '/home' },
            { path: 'home', component: () => import('@/views/home/HomeView.vue') },
            { path: 'search', component: SearchView, meta: { adSpaceId: 'ad-space-search', levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_SEARCH_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_SEARCH_BANNER_ID) } },
            { path: 'explore', component: ExploreView, meta: { adSpaceId: 'ad-space-explore', levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_EXPLORE_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_EXPLORE_BANNER_ID) } },
            { path: 'explore/add', name: 'ExploreAdd', component: () => import('@/views/explore/AddPlaceView.vue'), meta: { requiresAuth: true } },
            {
                path: 'trip',
                component: () => import('@/views/trip/TripListView.vue'),
                meta: {
                    adSpaceId: 'ad-space-trip',
                    levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_TRIP_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_TRIP_BANNER_ID)
                }
            },
            {
                path: 'store',
                component: () => import('@/views/store/StoreView.vue'),
                meta: {
                    adSpaceId: 'ad-space-store',
                    levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_STORE_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_STORE_BANNER_ID)
                }
            },
            { path: 'add', component: () => import('@/views/add-product/AddProductView.vue'), meta: { requiresAuth: true, noTabs: true } },
            { path: 'profile', component: () => import('@/views/profile/ProfileView.vue'), meta: { noAds: true } },
            {
        path: '/reels',
        name: 'FullReels',
        component: () => import('@/views/home/FullReelsView.vue'),
        meta: { noAds: true, noTabs: true }
    },
    {
        path: '/analytics/:type',
        name: 'Analytics',
        component: () => import('@/views/analytics/AnalyticsView.vue'),
        meta: { noTabs: true, noAds: true }
    }
        ],
    },
    {
        path: '/profile/menu/:section',
        name: 'ProfileSection',
        component: () => import('@/views/profile/ProfileView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/edit',
        name: 'EditProfile',
        component: () => import('@/views/profile/EditProfileView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/saved-items',
        name: 'SavedItems',
        component: () => import('@/views/profile/SavedItemsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/saved-locations',
        name: 'SavedLocations',
        component: () => import('@/views/profile/SavedLocationsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/scan-history',
        name: 'ScanHistory',
        component: () => import('@/views/profile/ScanHistoryView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/ingredient-encyclopedia',
        name: 'IngredientEncyclopedia',
        component: () => import('@/views/profile/IngredientEncyclopediaView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/ingredient-encyclopedia/:slug',
        name: 'IngredientArticleDetail',
        component: () => import('@/views/profile/IngredientArticleDetailView.vue'),
        props: true,
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/achievements',
        name: 'Achievements',
        component: () => import('@/views/profile/AchievementsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/invite-earn',
        name: 'InviteEarn',
        component: () => import('@/views/profile/InviteEarnView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/notifications',
        name: 'Notifications',
        component: () => import('@/views/notifications/NotificationsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/submissions/products',
        name: 'MyProducts',
        component: () => import('@/views/profile/MyProductsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/submissions/locations',
        name: 'MyLocations',
        component: () => import('@/views/profile/MyLocationsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/submissions/product-reports',
        name: 'MyProductReports',
        component: () => import('@/views/profile/MyProductReportsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/submissions/location-reports',
        name: 'MyLocationReports',
        component: () => import('@/views/profile/MyLocationReportsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/linked-accounts',
        name: 'LinkedAccounts',
        component: () => import('@/views/profile/LinkedAccountsView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/badge-shop',
        name: 'BadgeShop',
        component: () => import('@/views/profile/BadgeShopView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/profile/badge-customize',
        name: 'BadgeCustomize',
        component: () => import('@/views/profile/BadgeCustomizeView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/leaderboard',
        name: 'Leaderboard',
        component: () => import('@/views/leaderboard/LeaderboardView.vue'),
        meta: { noTabs: true, noAds: true }
    },

    { 
        path: '/place/:id', 
        name: 'PlaceDetail', 
        component: () => import('@/views/explore/PlaceDetailsView.vue'), 
        props: true, 
        meta: {
            adSpaceId: 'ad-space-place-detail',
            levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_PLACE_DETAIL_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_PLACE_DETAIL_BANNER_ID)
        }
    },
    { path: '/place/:id/edit', name: 'EditPlace', component: () => import('@/views/explore/AddPlaceView.vue'), },
    { path: '/place/:id/report', name: 'ReportPlaceView', component: () => import('@/views/explore/ReportPlaceView.vue'), props: true },

    // Business claim & dashboard
    { path: '/place/:id/claim', name: 'ClaimBusiness', component: () => import('@/views/business/ClaimBusinessView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/business', name: 'BusinessDashboard', component: () => import('@/views/business/BusinessDashboardView.vue'), meta: { requiresAuth: true, noAds: true } },
    // One redeem page for every store: the code itself tells the server which store it is for.
    { path: '/business/redeem', name: 'BusinessRedeem', component: () => import('@/views/business/RedeemCodeView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/business/:locationId/redeem', redirect: '/business/redeem' },
    { path: '/business/:locationId', name: 'BusinessManage', component: () => import('@/views/business/BusinessManageView.vue'), props: true, meta: { requiresAuth: true, requiresStoreAccess: true, noTabs: true, noAds: true } },

    // Communities and Events (organizer side). The server (RLS + RPCs) is the real gate; these only need a login.
    { path: '/communities', name: 'MyCommunities', component: () => import('@/views/community/MyCommunitiesView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/communities/all', name: 'CommunitiesAll', component: () => import('@/views/community/CommunitiesAllView.vue'), meta: { noAds: true } },
    { path: '/communities/apply', name: 'ApplyCommunity', component: () => import('@/views/community/ApplyCommunityView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/community/:slug', name: 'Community', component: () => import('@/views/community/CommunityView.vue'), meta: { noAds: true } },
    { path: '/community/:slug/claim', name: 'CommunityClaim', component: () => import('@/views/community/CommunityClaimView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/community/:slug/manage', name: 'CommunityManage', component: () => import('@/views/community/CommunityManageView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/community/:slug/events/new', name: 'EventNew', component: () => import('@/views/community/EventFormView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/events', name: 'Events', redirect: '/explore?events=1' },
    { path: '/events/mine', name: 'MyEvents', component: () => import('@/views/community/MyEventsView.vue'), meta: { requiresAuth: true, noAds: true } },
    { path: '/event/:id', name: 'Event', component: () => import('@/views/community/EventView.vue'), meta: { noAds: true } },
    { path: '/event/:id/check-in', name: 'EventCheckIn', component: () => import('@/views/community/EventCheckInView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/event/:id/door', name: 'EventDoor', component: () => import('@/views/community/EventDoorView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/event/:id/insights', name: 'EventInsights', component: () => import('@/views/community/EventInsightsView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },
    { path: '/event/:id/edit', name: 'EventEdit', component: () => import('@/views/community/EventFormView.vue'), meta: { requiresAuth: true, noTabs: true, noAds: true } },

    { path: '/stores/:storeId', name: 'discover-store', component: () => import('@/views/discover/StorePageView.vue') },
    { path: '/contributor/:productId', name: 'discover-contributor', component: () => import('@/views/discover/ContributorView.vue') },
    { path: '/item/:barcode', name: 'item-details', component: () => import('@/views/search/ItemDetailsView.vue'), meta: { adSpaceId: 'ad-space-item-details', levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_ITEM_DETAILS_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_ITEM_DETAILS_BANNER_ID) } },

    {
        path: '/partners',
        name: 'PartnersList',
        component: () => import('@/views/partner/PartnersListView.vue'),
        meta: { noAds: true }
    },
    {
        path: '/partner/:id/edit',
        name: 'PartnerEdit',
        component: () => import('@/views/partner/PartnerEditView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/partner/:id',
        name: 'PartnerDetail',
        component: () => import('@/views/partner/PartnerDetailView.vue'),
        props: true,
        meta: { noAds: true }
    },
    {
        path: '/qibla',
        name: 'Qibla',
        component: () => import('@/views/utilities/QiblaFinderView.vue')
    },
    {
        path: '/halalify',
        name: 'Halalify',
        component: () => import('@/views/home/HalalifyView.vue')
    },


    { 
      path: '/scan', 
      component: () => import('@/views/scan/ScanIngredientsView.vue'),
      // "Remember my choice": Auto Capture and Live Scan are their own screens, so go straight there
      // instead of opening this page first and forwarding from it (that flashed the picker).
      // Camera and Gallery are actions on this page, so they still open it. Moving between scan
      // screens (mode switcher, Back) is left alone so the picker stays reachable.
      beforeEnter: async (_to, from) => {
        if (from.path.startsWith('/scan')) return true
        const method = defaultScanMethod.value
        if (method !== 'auto' && method !== 'live') return true
        // A guest only gets this screen (Auto Capture and Live Scan send them back here), so a
        // remembered mode must not forward them, or the two redirects would loop.
        if (await isGuestSessionNow()) return true
        if (method === 'auto') return '/scan/auto'
        if (method === 'live' && isLiveVerdictSupported()) return '/scan/live'
        return true
      },
      meta: {
        requiresAuth: true,
        // Only this route may be opened by an anonymous guest (see guestScanGuard.ts).
        guestScan: true,
        adSpaceId: 'ad-space-scan-results',
        levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_SCAN_RESULTS_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_SCAN_RESULTS_BANNER_ID)
      }
    },
    { path: '/scan/auto', component: () => import('@/views/scan/AutoScanView.vue'), meta: { requiresAuth: true, noAds: true, noTabs: true } },
    { path: '/scan/live', component: () => import('@/views/scan/LiveVerdictView.vue'), meta: { requiresAuth: true, noAds: true, noTabs: true } },
    { path: '/scan/barcode', component: () => import('@/views/scan/BarcodeScanView.vue'), meta: { noAds: true, noTabs: true } },

    { path: '/news', component: () => import('@/views/news/NewsListView.vue') },
    { path: '/news/:id', name: 'news-detail', component: () => import('@/views/news/NewsDetailView.vue'), props: true, meta: { adSpaceId: 'ad-space-news-detail', levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_NEWS_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_NEWS_BANNER_ID) } },
    { path: '/news/add', component: () => import('@/views/news/AddNewsView.vue'), meta: { requiresAuth: true, requiresAdmin: true } },
    { path: '/news/edit/:id', component: () => import('@/views/news/AddNewsView.vue'), meta: { requiresAuth: true, requiresAdmin: true } },

    { path: '/report/:barcode', name: 'report', component: () => import('@/views/search/ReportView.vue'), meta: { requiresAuth: true }, props: true },

    { path: '/settings', component: () => import('@/views/profile/SettingsView.vue') },
    { path: '/legal', component: () => import('@/views/legal/LegalView.vue') },
    { path: '/credits', component: () => import('@/views/profile/CreditsView.vue') },
    { path: '/signup', component: () => import('@/views/auth/SignUpView.vue') },
    { path: '/login', component: () => import('@/views/auth/LoginView.vue') },
    { path: '/auth/line/callback', component: () => import('@/views/auth/LineCallbackView.vue') },
    { path: '/auth/line/native-callback', component: () => import('@/views/auth/LineNativeCallbackView.vue') },
    {
        path: '/update-password',
        name: 'UpdatePassword',
        component: () => import('@/views/auth/UpdatePasswordView.vue'),
        meta: { requiresAuth: true, noTabs: true, noAds: true }
    },
    {
        path: '/admin/review-products',
        component: () => import('@/views/admin/ReviewProductsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/review-locations',
        name: 'ReviewLocations',
        component: () => import('@/views/admin/ReviewLocationsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/points-logs',
        component: () => import('@/views/admin/PointsLogsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/scan-logs',
        component: () => import('@/views/admin/ScanLogsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/audit-log',
        component: () => import('@/views/admin/AuditLogView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        // Deep link target for notifications and the web (myapp://survey, https://halalformosa.com/survey).
        // Not a page of its own: after the auth guard has run it asks Home to open the survey flow.
        path: '/survey',
        component: { render: () => null },
        meta: { requiresAuth: true, noTabs: true, noAds: true },
        beforeEnter: () => {
            requestYearlySurveyFlow()
            return { path: '/home', replace: true }
        }
    },
    {
        path: '/admin/tools',
        component: () => import('@/views/admin/AdminToolsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/communities',
        component: () => import('@/views/admin/CommunityReviewView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/event-review',
        component: () => import('@/views/admin/EventReviewView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/event-sponsors',
        component: () => import('@/views/admin/EventSponsorsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/app-versions',
        component: () => import('@/views/admin/AppVersionsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/app-settings',
        component: () => import('@/views/admin/AppSettingsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/system-health',
        component: () => import('@/views/admin/SystemHealthView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/subscriptions',
        component: () => import('@/views/admin/SubscriptionsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/announcements',
        component: () => import('@/views/admin/AnnouncementsAdminView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    { path: '/learn', component: () => import('@/learn/LearnListView.vue') },
    { path: '/learn/course/:slug', component: () => import('@/learn/CourseView.vue'), meta: { noAds: true, noTabs: true } },
    { path: '/learn/article/:slug', component: () => import('@/learn/ArticleView.vue'), meta: { noAds: true, noTabs: true } },
    { path: '/learn/manage/:slug', component: () => import('@/learn/LearnFormView.vue'), meta: { requiresAuth: true, noAds: true, noTabs: true } },
    {
        path: '/admin/unknown-barcodes',
        component: () => import('@/views/admin/UnknownBarcodesView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/app-errors',
        component: () => import('@/views/admin/AppErrorsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/reviews',
        component: () => import('@/views/admin/ReviewModerationView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/line-activity',
        component: () => import('@/views/admin/LineActivityView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/survey',
        component: () => import('@/views/admin/SurveyResultsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/analytics',
        name: 'AnalyticsDashboard',
        component: () => import('@/views/admin/AnalyticsDashboardView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/master-data',
        component: () => import('@/views/admin/AdminMasterData.vue'),
        meta: { requiresAdmin: true }
    },
    {
        path: '/admin/master-data/:table',
        component: () => import('@/views/admin/AdminMasterDataEditor.vue'),
        meta: { requiresAdmin: true }
    },
    {
        path: '/admin/referrals',
        component: () => import('@/views/admin/ReferralsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/duplicate-products',
        name: 'DuplicateProducts',
        component: () => import('@/views/admin/DuplicateProductsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/halalify-phrases',
        name: 'HalalifyPhrasesEditor',
        component: () => import('@/views/admin/HalalifyPhrasesEditorView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/users',
        name: 'UsersList',
        component: () => import('@/views/admin/UsersListView.vue'),
        meta: { requiresAdmin: true }
    },
    {
        path: '/admin/users/:id',
        name: 'UserDetail',
        component: () => import('@/views/admin/UserDetailView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true }
    },
    {
        path: '/admin/merchant/applications',
        name: 'AdminMerchantApplications',
        component: () => import('@/views/admin/MerchantApplicationsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/location-reports',
        name: 'LocationReports',
        component: () => import('@/views/admin/LocationReportsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/location-claims',
        name: 'AdminLocationClaims',
        component: () => import('@/views/admin/LocationClaimsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/location-edit-requests',
        name: 'AdminLocationEditRequests',
        component: () => import('@/views/admin/LocationEditRequestsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/product-reports',
        name: 'ProductReports',
        component: () => import('@/views/admin/ProductReportsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/admin/contributor-applications',
        name: 'ContributorApplications',
        component: () => import('@/views/admin/ContributorApplicationsView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },


    // Store sub-routes (outside tabs)
    {
        path: '/store/product/:id',
        name: 'StoreProductDetail',
        component: () => import('@/views/store/StoreProductDetailView.vue'),
        props: true,
        meta: {
            adSpaceId: 'ad-space-store-detail',
            levelPlayAdId: getLevelPlayAdId(import.meta.env.VITE_LEVELPLAY_IOS_STORE_DETAIL_BANNER_ID, import.meta.env.VITE_LEVELPLAY_ANDROID_STORE_DETAIL_BANNER_ID)
        }
    },
    {
        path: '/store/merchant/:id',
        name: 'MerchantStore',
        component: () => import('@/views/store/MerchantStoreView.vue'),
        props: true,
        meta: { noAds: true }
    },
    {
        path: '/store/checkout',
        name: 'StoreCheckout',
        component: () => import('@/views/store/StoreCheckoutView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/store/order-success',
        name: 'StoreOrderSuccess',
        component: () => import('@/views/store/StoreOrderSuccessView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/store/payment-result/:orderId?',
        name: 'PaymentResult',
        component: () => import('@/views/store/PaymentResultView.vue'),
        meta: { noAds: true }
    },
    {
        path: '/store/my-orders',
        name: 'UserOrders',
        component: () => import('@/views/store/UserOrdersView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/product/add',
        name: 'MerchantAddProduct',
        component: () => import('@/views/store/MerchantAddProductView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/product/edit/:id',
        name: 'MerchantEditProduct',
        component: () => import('@/views/store/MerchantAddProductView.vue'),
        props: true,
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/admin/store/orders',
        name: 'AdminStoreOrders',
        component: () => import('@/views/store/AdminStoreOrdersView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/store/chat/:conversationId',
        name: 'StoreChat',
        component: () => import('@/views/store/StoreChatView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/admin/store/chat-inbox',
        name: 'AdminStoreChatInbox',
        component: () => import('@/views/store/AdminStoreChatInboxView.vue'),
        meta: { requiresAuth: true, requiresAdmin: true, noAds: true }
    },
    {
        path: '/store/chat-inbox',
        name: 'UserStoreChatInbox',
        component: () => import('@/views/store/UserStoreChatInboxView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/settings',
        name: 'MerchantStoreSettings',
        component: () => import('@/views/store/MerchantStoreSettingsView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/products',
        name: 'MerchantProductList',
        component: () => import('@/views/store/MerchantProductListView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/orders',
        name: 'MerchantStoreOrders',
        component: () => import('@/views/store/AdminStoreOrdersView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/chat-inbox',
        name: 'MerchantStoreChatInbox',
        redirect: { path: '/store/chat-inbox', query: { tab: 'selling' } }
    },
    {
        path: '/store/drop/:id',
        name: 'StoreDrop',
        component: () => import('@/views/store/StoreDropView.vue'),
        meta: { noAds: true }
    },
    {
        path: '/merchant/store/drops',
        name: 'MerchantDrops',
        component: () => import('@/views/store/MerchantDropsView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/drops/:id',
        name: 'MerchantDropEdit',
        component: () => import('@/views/store/MerchantDropEditView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/posts',
        name: 'MerchantPosts',
        component: () => import('@/views/store/MerchantPostsView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/posts/new',
        name: 'MerchantPostNew',
        component: () => import('@/views/store/MerchantPostsView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/store/sales',
        name: 'MerchantSales',
        component: () => import('@/views/store/MerchantSalesView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/store/receipt/:id',
        name: 'OrderReceipt',
        component: () => import('@/views/store/OrderReceiptView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/merchant/register',
        name: 'MerchantRegistration',
        component: () => import('@/views/store/MerchantRegistrationView.vue'),
        meta: { requiresAuth: true, noAds: true }
    },
    {
        path: '/maintenance',
        name: 'Maintenance',
        component: {
            render() { return null; }
        },
        meta: { noAds: true, noTabs: true }
    }

    

];

async function isGuestSessionNow(): Promise<boolean> {
    try {
        const { data } = await supabase.auth.getSession()
        return isGuestUser(data.session?.user)
    } catch {
        return false
    }
}

// PREVIEW ONLY: IslamTaiwan partner screens (dev server, or a test build with VITE_PARTNER_PREVIEW=1).
if (import.meta.env.DEV || import.meta.env.VITE_PARTNER_PREVIEW === '1') {
    // A test build has no address bar: FORMMIT's community page in the app opens its preview.
    const community = routes.find(r => r.name === 'Community')
    if (community && import.meta.env.VITE_PARTNER_PREVIEW === '1') {
        community.beforeEnter = to => String(to.params.slug).startsWith('formmit-') ? '/dev/komunitas/formmit' : true
    }
    routes.push({ path: '/dev/komunitas/:slug', component: () => import('@/views/community/CommunityView.vue'), beforeEnter: async () => { await (await import('@/dev/formmitPreview')).installFormmitPreview() }, meta: { noAds: true } })
    routes.push({ path: '/dev/partner-review', component: () => import('@/dev/PartnerReviewPreview.vue'), meta: { noAds: true, noTabs: true } })
    routes.push({ path: '/dev/community-learn/:slug', component: () => import('@/dev/CommunityLearnForm.vue'), meta: { requiresAuth: true, noAds: true, noTabs: true } })
    routes.push({ path: '/dev/partner-learn', component: () => import('@/dev/PartnerLearnPreview.vue'), meta: { noAds: true, noTabs: true } })
    routes.push({ path: '/dev/partner-course/:slug', component: () => import('@/dev/PartnerCoursePreview.vue'), meta: { noAds: true, noTabs: true } })
    routes.push({ path: '/dev/partner-article/:slug', component: () => import('@/dev/PartnerArticlePreview.vue'), meta: { noAds: true, noTabs: true } })
}

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes
});

// ✅ Cleaner guard
// Slug links (/event/friday-halaqah-d99631f8): find the full id before the page reads it.
router.beforeResolve(async (to) => {
    if (to.matched.some((r) => r.path.startsWith('/event/:id'))) {
        await rememberEventId(String(to.params.id), (prefix) => EventsService.findEventId(prefix));
    }
});

// Home opens with only the text it needs; every other page waits for the rest (a local
// file, loaded once), so no page is ever drawn with missing words.
router.beforeEach(async (to) => {
    if (to.path !== '/' && to.path !== '/home') await loadLaterMessages();
});

router.beforeEach(async (to, from, next) => {
    // 🛡️ Anti-Bot & Anti-Scraping Guard
    if (performBotChecks()) {
        if (to.path !== '/maintenance') {
            return next('/maintenance');
        }
    }

    let session = null;
    try {
        const TIMED_OUT = Symbol('router-get-session-timeout');
        const raced = await Promise.race([
            supabase.auth.getSession(),
            new Promise<typeof TIMED_OUT>((resolve) => setTimeout(() => resolve(TIMED_OUT), 2000))
        ]);
        if (raced !== TIMED_OUT) {
            session = raced.data.session;
        }
    } catch (e) {
        console.warn('⚠️ [Router] getSession timeout/error:', e);
    }

    // getSession() can come back empty or time out when offline / on a dead connection —
    // trust the already-restored in-memory user instead of bouncing them to /login.
    if (!session && currentUser.value) {
        session = { user: currentUser.value } as any;
    }

    // Same idea while "online": a flaky connection right after the app resumes makes
    // getSession() return null without touching the saved login. supabase-js removes the
    // stored session itself when a login is truly over (logout / token rejected by the
    // server), so a saved session means the user is still logged in — let them through and
    // the background refresh will catch up.
    if (!session) {
        const stored = await readStoredSession();
        if (stored?.user) {
            session = { user: stored.user } as any;
        }
    }

    // 👤 Guest scan: only routes marked meta.guestScan consult the guest status. Members
    // pass through untouched; a freshly created guest returns here, before the profile
    // checks below. A guest is never sent to the profile wizard (needsProfileSetup).
    if (to.meta.guestScan) {
        const guestResult = await resolveGuestScanAccess(session, to.fullPath)
        if (guestResult.kind === 'redirect') return next(guestResult.to)
        if (guestResult.kind === 'guest') return next()
    }

    // 👤 A guest only gets the main scanner: Auto Capture and Live Scan (Pro) go back to /scan.
    const guestScanPath = guestMainScanRedirect(to.path, session?.user)
    if (guestScanPath) return next({ path: guestScanPath, replace: true })

    // 🚫 Needs auth but not logged in. A guest (anonymous scan session) counts as not logged
    // in here, except on the scanner screens.
    if (to.meta.requiresAuth && (!session || guestBlockedFromRoute(to.path, to.meta, session.user))) {
        return next({
            path: '/login',
            query: { redirect: to.fullPath }
        })
    }

    // 🏪 Per-store management routes (/business/:locationId/...): admins (can check)
    // and the store's owners/managers (can manage) only. Writes are also enforced
    // server-side; this keeps everyone else from even seeing the screens.
    if (to.meta.requiresStoreAccess) {
        const locId = Number(to.params.locationId)
        if (!Number.isInteger(locId) || !(await canManageLocation(locId))) {
            toastController.create({
                message: String(i18n.global.t('business.noAccess')),
                duration: 3000,
                position: 'bottom'
            }).then(t => t.present()).catch(() => { /* toast is best-effort */ })
            return next({ path: Number.isInteger(locId) ? `/place/${locId}` : '/business', replace: true })
        }
    }

    // 🔐 Admin / Contributor guard
    if (to.meta.requiresAdmin && !(isAdmin.value || isContributor.value)) {
        return next('/home')
    }

    // 🚨 Enforce profile completion: members only, once their profile has loaded (a guest has no
    // profile to complete and is never sent to the wizard)
    if (needsProfileSetup({
        user: session?.user,
        profileLoaded: profileLoaded.value,
        profileComplete: isProfileComplete.value,
        profileSkipped: profileSkipped.value,
    })) {
        const allowedWithoutCompletion = ['/profile/edit', '/logout'];
        if (!allowedWithoutCompletion.includes(to.path)) {
            return next({
                path: '/profile/edit',
                replace: true,
                query: { redirect: to.fullPath }
            })
        }
    }

    next()
})



export default router;
