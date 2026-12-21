<template>
  <ion-page>
    <ion-tabs>
      <ion-router-outlet />

      <!-- Bottom tab bar -->
      <ion-tab-bar v-show="!route.meta.noTabs" slot="bottom" id="footer-tabs" class="floating-tab-bar">
        <ion-tab-button tab="home" href="/home">
          <div class="tab-content">
            <div class="tab-icon-wrapper">
              <ion-icon :icon="homeOutline" />
              <div v-if="isAuthenticated && homeBadgeCount > 0" class="tab-dot">{{ homeBadgeCount > 9 ? '9+' : homeBadgeCount }}</div>
            </div>
            <ion-label>{{ $t('main.home') }}</ion-label>
          </div>
        </ion-tab-button>

        <ion-tab-button tab="search" href="/search">
          <div class="tab-content">
            <div class="tab-icon-wrapper">
              <ion-icon :icon="gridOutline" />
            </div>
            <ion-label>{{ $t('main.product') }}</ion-label>
          </div>
        </ion-tab-button>

        <ion-tab-button tab="explore" href="/explore">
          <div class="tab-content">
            <div class="tab-icon-wrapper">
              <ion-icon :icon="mapOutline" />
            </div>
            <ion-label>{{ $t('main.explore') }}</ion-label>
          </div>
        </ion-tab-button>

        <ion-tab-button tab="trip" href="/trip">
          <div class="tab-content">
            <div class="tab-icon-wrapper">
              <ion-icon :icon="compassOutline" />
            </div>
            <ion-label>{{ $t('main.trip') }}</ion-label>
          </div>
        </ion-tab-button>

        <ion-tab-button tab="store" href="/store">
          <div class="tab-content">
            <div class="tab-icon-wrapper">
              <ion-icon :icon="bagHandleOutline" />
            </div>
            <ion-label>{{ $t('main.store') }}</ion-label>
          </div>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonTabBar, IonTabButton, IonTabs, IonLabel, IonIcon, IonRouterOutlet, IonPage
} from '@ionic/vue'
import {
  compassOutline,
  homeOutline,
  gridOutline, mapOutline,
  bagHandleOutline
} from 'ionicons/icons'
import { supabase } from '@/plugins/supabaseClient'
import { isMemberSession } from '@/utils/guestAwareness'
import { useDailyMissions } from '@/composables/useDailyMissions'
import { useNotifications } from '@/composables/useNotifications'
import { scheduleExploreWarmUp } from '@/services/explorePlaces'
import { scheduleRoutePrefetch } from '@/services/routePrefetch'

const route = useRoute()
const router = useRouter()

const { missions, allCompleted, claimedBonus, fetchProgress } = useDailyMissions()
const { totalUnreadCount } = useNotifications()

// Everything the user has yet to check on Home: unread notifications, plus
// missions still to complete (and the bonus, once earned but unclaimed).
const homeBadgeCount = computed(() => {
  const missionsLeft = missions.value.filter(m => !m.completed).length
    + (allCompleted.value && !claimedBonus.value ? 1 : 0)
  return totalUnreadCount.value + missionsLeft
})

const isAuthenticated = ref(false)
const profilePic = ref<string | null>(null)

let authSub: any = null
let stopRoutePrefetch: (() => void) | null = null

async function syncSession(session?: any) {
  if (!session) {
    const res = await supabase.auth.getSession()
    session = res.data.session
  }

  // A guest (anonymous scan session) is shown and treated like a visitor (no missions or points)
  isAuthenticated.value = isMemberSession(session)
  profilePic.value = isAuthenticated.value ? session?.user?.user_metadata?.avatar_url ?? null : null

  if (isAuthenticated.value) {
    fetchProgress()
  }
}

onMounted(async () => {
  // Get the Explore tab ready (Maps library, and nearby places on a fresh
  // install) once the first screen has settled, so its first open is instant.
  scheduleExploreWarmUp()
  // Then load the code of the pages people open next (place and product
  // details, scan, profile, other tabs) at idle moments, so the first tap on
  // them doesn't wait for their chunk. Code only, no data.
  stopRoutePrefetch = scheduleRoutePrefetch(router)

  await syncSession()

  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    syncSession(session)
  })

  authSub = data.subscription
})

onBeforeUnmount(() => {
  authSub?.unsubscribe()
  stopRoutePrefetch?.()
})
</script>

<style scoped>
/* Let the router-outlet fill the whole ion-tabs area edge-to-edge, so page
   content runs the full height of the screen behind the floating tab bar
   instead of stopping above it. */
ion-tabs {
  position: relative;
}

ion-tabs > ion-router-outlet {
  position: absolute;
  inset: 0;
}

/* Floating, translucent tab bar — overlaid on top of content, not pushing it up */
.floating-tab-bar {
  --background: transparent;
  background: rgba(var(--card-bg-rgb), 0.88);
  backdrop-filter: blur(30px) saturate(180%);
  -webkit-backdrop-filter: blur(30px) saturate(180%);
  position: absolute;
  left: 12px;
  right: 12px;
  bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  z-index: 10;
  margin: 0;
  padding: 4px;
  height: 48px;
  border-radius: 999px;
  overflow: hidden;
  border: 1px solid var(--card-border);
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.14);
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  transition: transform 0.35s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.25s ease;
}

ion-tab-button {
  --padding-top: 0;
  --padding-bottom: 0;
  --padding-start: 0;
  --padding-end: 0;
  flex: 1 1 0;
  width: auto;
  margin: 0;
}

/* Active tab: a soft pill wraps the whole icon+label, not just the icon */
.tab-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  padding: 6px 4px;
  border-radius: 20px;
  transition: background-color 0.2s ease, transform 0.2s ease;
}

ion-tab-button.tab-selected .tab-content {
  transform: translateY(-1px);
}

.tab-icon-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 26px;
  border-radius: 999px;
}

.tab-icon-wrapper ion-icon {
  font-size: 19px;
  transition: color 0.2s ease;
}

ion-tab-button ion-label {
  font-size: 10.5px;
  font-weight: 600;
  margin-top: 3px;
  display: none;
}


.tab-dot {
  box-sizing: border-box;
  position: absolute;
  top: -9px;
  right: -8px;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--hf-danger-fill, var(--ion-color-danger));
  color: #fff;
  font-size: 12px;
  font-weight: 800;
  line-height: 1;
  border-radius: 999px;
  border: 2px solid var(--card-bg);
  box-shadow: 0 0 5px rgba(var(--ion-color-danger-rgb), 0.5);
  z-index: 10001; /* Stay above ion-modal sheet */
}
</style>

<!-- Not scoped on purpose: the class is on <body>, set by ExploreView while navigation mode is on -->
<style>
/* Discover: the bar docks flat at the bottom edge, dark, like Instagram Reels, so the feed gets the focus. */
body.discover-immersive #footer-tabs {
  left: 0;
  right: 0;
  bottom: 0;
  /* ion-tab-bar is content-box (Ionic forces it), so: 52 content + 4 top padding + the safe area = 56 + safe area in all. */
  height: 52px;
  padding: 4px 8px env(safe-area-inset-bottom, 0px);
  border-radius: 0;
  border: 0;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: none;
  background: #000;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
}
body.discover-immersive #footer-tabs ion-tab-button { --color: rgba(255, 255, 255, 0.62); --color-selected: #fff; }
body.discover-immersive #footer-tabs ion-tab-button.tab-selected .tab-content { background: rgba(255, 255, 255, 0.14); transform: none; }
body.explore-nav-active #footer-tabs {
  transform: translateY(calc(100% + 40px));
  opacity: 0;
  pointer-events: none;
}
</style>
