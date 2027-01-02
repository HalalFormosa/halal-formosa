<template>
  <ion-card class="compact-section">
    <ion-card-header>
      <div class="card-header-row">
        <ion-card-title>
          {{ $t('dailyMissions.title') }}
        </ion-card-title>

        <ion-button
          fill="clear"
          size="small"
          color="carrot"
          @click="showModal = true"
          class="view-all-btn"
        >
          {{ $t('dailyMissions.viewAll') }}
          <div v-if="remainingCount > 0" class="red-dot">{{ remainingCount > 9 ? '9+' : remainingCount }}</div>
        </ion-button>
      </div>
    </ion-card-header>

    <ion-card-content>
      <div v-if="loading" class="discover-grid compact-grid">
        <ion-card
          v-for="n in 3"
          :key="'mission-skel-' + n"
          class="discover-item discover-item--compact"
        >
          <ion-skeleton-text animated style="width:100%;height:70px;border-radius:10px;" />
          <ion-skeleton-text animated style="width:80%;height:14px;margin:6px auto;" />
        </ion-card>
      </div>

      <!-- Completion Message (Dashboard) -->
      <div v-else-if="allCompleted && claimedBonus" class="completion-message fade-in" style="margin-top: 0;">
        <ion-icon :icon="checkmarkCircle" class="done-icon"></ion-icon>
        <p>{{ $t('dailyMissions.allCompletedMsg') }}</p>
      </div>

      <div v-else class="discover-grid compact-grid">
        <!-- Bonus Card (Dashboard version) -->
        <ion-card 
          v-if="bonusReady"
          :class="[
            'discover-item',
            'discover-item--compact',
            'bonus-dashboard-card',
            { 'is-claimed': claimedBonus }
          ]"
          button
          @click="handleClaimBonus"
        >
          <div class="mission-icon-container">
            <ion-icon :icon="claimedBonus ? checkmarkCircle : rocketOutline" class="bonus-icon"></ion-icon>
            <div class="pulse-ring" v-if="!claimedBonus"></div>
          </div>
          <ion-label class="discover-label discover-label--compact">
            <p class="discover-name" style="margin-top: 3px; font-weight: 800;">
              {{ claimedBonus ? $t('dailyMissions.bonusClaimed') : $t('dailyMissions.claimBonus') }}
            </p>
            <p class="discover-points">{{ $t('dailyMissions.bonusPoints', { label: $t('dailyMissions.xp') }) }}</p>
          </ion-label>
        </ion-card>

        <!-- Mission Cards -->
        <ion-card 
          v-for="mission in missions" 
          :key="mission.id" 
          :class="[
            'discover-item',
            'discover-item--compact',
            { 'is-done': mission.completed }
          ]"
          button
          @click="navigateToMission(mission.id)"
        >
          <div class="mission-icon-container">
            <ion-icon :icon="getIcon(mission.icon)" :color="mission.completed ? undefined : 'medium'"></ion-icon>
            <div v-if="mission.completed" class="done-badge" data-testid="mission-done"><ion-icon :icon="checkmark" /></div>
            <div class="mission-progress-overlay" v-else>
               <svg viewBox="0 0 36 36" class="mini-circular-chart">
                <path class="circle-bg" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
                <path class="circle" :style="{ strokeDasharray: Math.min(100, (mission.current / mission.required) * 100) + ', 100' }" d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" />
              </svg>
            </div>
          </div>
          <ion-label class="discover-label discover-label--compact">
            <p class="discover-name" style="margin-top: 3px;">{{ $t('dailyMissions.missions.' + mission.id) }}</p>
            <p class="discover-points">{{ mission.current }}/{{ mission.required }} • +{{ mission.points }} {{ $t('dailyMissions.xp') }}</p>
          </ion-label>
        </ion-card>
      </div>
    </ion-card-content>

    <!-- Details Modal -->
    <ion-modal :is-open="showModal" @didDismiss="showModal = false" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 0.95]" class="missions-modal">
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ $t('dailyMissions.title') }}</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="showModal = false">{{ $t('dailyMissions.close') }}</ion-button>
          </ion-buttons>
        </ion-toolbar>
      </ion-header>
      <ion-content class="ion-padding">
        <div class="missions-vertical-list">
          <div 
            v-for="mission in missions" 
            :key="mission.id" 
            class="v-mission-item"
            :class="{ completed: mission.completed }"
            @click="navigateToMission(mission.id)"
            style="cursor: pointer;"
          >
            <div class="v-mission-info">
              <div class="v-icon-wrap">
                <ion-icon :icon="mission.completed ? checkmark : getIcon(mission.icon)" :color="mission.completed ? undefined : 'medium'"></ion-icon>
              </div>
              <div class="v-text-wrap">
                <div class="v-label">{{ $t('dailyMissions.missions.' + mission.id) }}</div>
                <div class="v-progress-text">{{ mission.current }} / {{ mission.required }} {{ $t('dailyMissions.completed') }}</div>
              </div>
              <div class="v-points">+{{ mission.points }} {{ $t('dailyMissions.xp') }}</div>
            </div>
            <ion-progress-bar :value="mission.current / mission.required" color="carrot"></ion-progress-bar>
          </div>

          <div 
            class="v-mission-item bonus-item" 
            :class="{ 
              'completed': claimedBonus, 
              'can-claim': bonusReady && !claimedBonus 
            }"
            @click="handleClaimBonus"
            style="cursor: pointer;"
          >
            <div class="v-mission-info">
              <div class="v-icon-wrap" :class="{ 'pulse-bg': bonusReady && !claimedBonus }">
                <ion-icon :icon="claimedBonus ? checkmark : giftOutline" :color="claimedBonus ? undefined : (bonusReady ? 'carrot' : 'medium')"></ion-icon>
              </div>
              <div class="v-text-wrap">
                <div class="v-label">{{ $t('dailyMissions.dailyBonus') }}</div>
                <div class="v-progress-text">
                  <span v-if="claimedBonus">{{ $t('dailyMissions.alreadyClaimed') }}</span>
                  <span v-else-if="bonusReady">{{ $t('dailyMissions.claimXpBonus') }}</span>
                  <span v-else>{{ $t('dailyMissions.dailyBonusDesc') }}</span>
                </div>
              </div>
              <div class="v-points">+50 {{ $t('dailyMissions.xp') }}</div>
            </div>
            <ion-progress-bar 
              :value="claimedBonus ? 1 : (bonusReady ? 1 : bonusProgress)" 
              color="carrot"
            ></ion-progress-bar>
          </div>

          <!-- Completion Message (Modal) -->
          <div v-if="allCompleted && claimedBonus" class="modal-completion-info">
             <p>{{ $t('dailyMissions.masteryAchieved') }}</p>
             <small>{{ $t('dailyMissions.comeBackTomorrow') }}</small>
          </div>
        </div>
      </ion-content>
    </ion-modal>
  </ion-card>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  IonIcon, IonButton, IonModal,
  IonHeader, IonToolbar, IonTitle, IonButtons, IonContent, IonProgressBar,
  IonCard, IonCardHeader, IonCardTitle, IonCardContent, onIonViewWillEnter, IonSkeletonText, IonLabel
} from '@ionic/vue'
import {
  rocketOutline, scanOutline, heartOutline, locationOutline,
  barcodeOutline, addCircleOutline, checkmarkCircle, homeOutline,
  giftOutline, compassOutline, checkmark
} from 'ionicons/icons'
import { useDailyMissions } from '@/composables/useDailyMissions'

const showModal = ref(false)
const { missions, loading, claimedBonus, allCompleted, bonusReady, bonusProgress, openModalRequested, fetchProgress, checkAndAwardBonus } = useDailyMissions()
const router = useRouter()

// Lets external entry points (e.g. the notifications feed's "Daily Mission
// still available" nudge) open the details modal directly. A reactive flag
// rather than a route query param: `immediate: true` catches a request made
// before this component even mounted, with no dependency on route-guard/
// auth-check/mount-order timing across the navigation.
watch(openModalRequested, (requested) => {
  if (!requested) return
  showModal.value = true
  openModalRequested.value = false
}, { immediate: true })

// Missions still to complete, plus the bonus itself once it is ready but not
// claimed yet. Nothing once the bonus is claimed: the day's missions are done.
const remainingCount = computed(() => {
  if (claimedBonus.value) return 0
  const incomplete = missions.value.filter(m => !m.completed).length
  return incomplete + (bonusReady.value && !claimedBonus.value ? 1 : 0)
})

const navigateToMission = (id: string) => {
  showModal.value = false
  
  switch(id) {
    case 'open_app':
      router.push('/home')
      break
    case 'scan_ingredients':
      router.push('/scan')
      break
    case 'find_muslim_friendly':
      router.push('/scan')
      break
    case 'view_place_details':
      router.push('/explore')
      break
    case 'scan_barcode':
      router.push('/scan/barcode') // the barcode scanner itself; it logs the scan the mission counts
      break
    case 'add_product':
      router.push('/add')
      break
    case 'review_place':
      router.push('/explore')
      break
    case 'discover_products':
      router.push('/search') // Discover is the default view there
      break
  }
}

const getIcon = (name: string) => {
  switch(name) {
    case 'scan-outline': return scanOutline
    case 'heart-outline': return heartOutline
    case 'location-outline': return locationOutline
    case 'barcode-outline': return barcodeOutline
    case 'add-circle-outline': return addCircleOutline
    case 'home-outline': return homeOutline
    case 'compass-outline': return compassOutline
    default: return rocketOutline
  }
}

async function handleClaimBonus() {
  await checkAndAwardBonus()
}

onMounted(() => {
  fetchProgress()
})

onIonViewWillEnter(() => {
  fetchProgress()
})
</script>

<style scoped>
.missions-modal {
  --border-radius: var(--radius-xl) var(--radius-xl) 0 0;
}

.mission-icon-container {
  width: 100%;
  height: 70px;
  background: var(--ion-background-color);
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.8rem;
  position: relative;
  box-shadow: inset 0 0 10px rgba(0,0,0,0.02);
}

.bonus-card-premium .mission-icon-container {
  background: linear-gradient(135deg, var(--ion-background-color) 0%, rgba(var(--ion-color-carrot-rgb), 0.1) 100%);
}

.is-completed.bonus-card-premium .mission-icon-container {
  background: linear-gradient(135deg, var(--ion-background-color) 0%, rgba(var(--ion-color-success-rgb), 0.15) 100%);
}

/* Done = brand orange with full-contrast text (green is kept for scan verdicts only) */
.discover-item.is-done {
  border: 2px solid var(--ion-color-carrot) !important;
  --background: rgba(var(--ion-color-carrot-rgb), 0.14);
  --background: color-mix(in srgb, var(--ion-color-carrot) 14%, var(--card-inner-bg, #fff));
}
.is-done .discover-name,
.is-done .discover-points,
.is-done .mission-icon-container ion-icon:not(.done-badge ion-icon) {
  color: var(--ion-text-color);
}
.is-done .discover-name { font-weight: var(--hf-weight-bold); }
.is-done .mission-icon-container { background: rgba(var(--ion-color-carrot-rgb), 0.16); }

.done-badge {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--ion-color-carrot);
  display: flex;
  align-items: center;
  justify-content: center;
}
.done-badge ion-icon { font-size: 15px; color: #000; }

.mini-badge {
  position: absolute;
  top: -4px;
  right: -4px;
  font-size: var(--hf-text-caption);
  --padding-start: 4px;
  --padding-end: 4px;
  border-radius: 4px;
}

.discover-points {
  font-size: var(--hf-text-caption);
  color: var(--ion-color-carrot);
  font-weight: var(--hf-weight-bold);
  margin-top: 2px;
}

.mission-progress-overlay {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 18px;
  height: 18px;
}

.mini-circular-chart {
  display: block;
}

.circle-bg {
  fill: none;
  stroke: #eee;
  stroke-width: 4;
}

.circle {
  fill: none;
  stroke-width: 4;
  stroke-linecap: round;
  stroke: var(--ion-color-carrot);
  transition: stroke-dasharray 0.3s ease;
}

/* Modal Vertical List */
.missions-vertical-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.v-mission-item {
  background: var(--ion-color-light);
  padding: 16px;
  border-radius: 16px;
}

.v-mission-info {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
}

.v-icon-wrap {
  width: 40px;
  height: 40px;
  background: var(--ion-background-color);
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.4rem;
}

.v-text-wrap {
  flex: 1;
}

.v-label {
  font-weight: var(--hf-weight-bold);
  font-size: var(--hf-text-heading);
}

.v-progress-text {
  font-size: var(--hf-text-caption);
  color: var(--ion-color-medium);
}

.v-points {
  font-weight: var(--hf-weight-bold);
  color: var(--ion-color-carrot);
}

/* Bonus Item Styling (Modal) */
.bonus-item.can-claim {
  border: 1.5px solid var(--ion-color-carrot);
  animation: gentlePulse 2s infinite;
}

/* a finished row reads as finished: orange outline, tint and a check, not a faded one */
.v-mission-item.completed {
  border: 2px solid var(--ion-color-carrot);
  background: rgba(var(--ion-color-carrot-rgb), 0.12);
}
.v-mission-item.completed .v-icon-wrap { background: var(--ion-color-carrot); }
.v-mission-item.completed .v-icon-wrap ion-icon { color: #000; }
.v-mission-item.completed .v-label { font-weight: var(--hf-weight-bold); }

.pulse-bg {
  animation: pulseBg 2s infinite;
}

@keyframes gentlePulse {
  0% { box-shadow: 0 0 0 0 rgba(var(--ion-color-carrot-rgb), 0.2); }
  70% { box-shadow: 0 0 0 8px rgba(var(--ion-color-carrot-rgb), 0); }
  100% { box-shadow: 0 0 0 0 rgba(var(--ion-color-carrot-rgb), 0); }
}

@keyframes pulseBg {
  0% { transform: scale(1); background: var(--ion-background-color); }
  50% { transform: scale(1.05); background: rgba(var(--ion-color-carrot-rgb), 0.1); }
  100% { transform: scale(1); background: var(--ion-background-color); }
}



.loading-state {
  width: 100%;
  display: flex;
  justify-content: center;
  padding: 20px;
}

/* Red Dot Indicator */
.view-all-btn {
  position: relative;
}

.red-dot {
  box-sizing: border-box;
  position: absolute;
  top: -9px;
  right: -10px;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--ion-color-danger);
  color: #fff;
  font-size: var(--hf-text-caption);
  font-weight: var(--hf-weight-bold);
  line-height: 1;
  border-radius: 999px;
  border: 2px solid var(--ion-card-background, #fff);
  box-shadow: 0 0 5px rgba(var(--ion-color-danger-rgb), 0.5);
  z-index: 10;
}

/* Bonus card. Ready to claim: solid orange with black text. Claimed: tinted orange with the normal text colour.
   Both read the same in the light and the dark theme. */
.bonus-dashboard-card {
  background: var(--ion-color-carrot) !important;
  border-color: var(--ion-color-carrot) !important;
  border-style: solid !important;
  border-width: 2px !important;
  box-shadow: 0 4px 15px rgba(var(--ion-color-carrot-rgb), 0.3) !important;
  padding: 0 !important;
}
.bonus-dashboard-card .discover-name,
.bonus-dashboard-card .discover-points,
.bonus-dashboard-card .bonus-icon {
  color: #000 !important;
}

.bonus-dashboard-card.is-claimed {
  background: rgba(var(--ion-color-carrot-rgb), 0.14) !important;
  background: color-mix(in srgb, var(--ion-color-carrot) 14%, var(--card-inner-bg, #fff)) !important;
  box-shadow: none !important;
}
.bonus-dashboard-card.is-claimed .discover-name,
.bonus-dashboard-card.is-claimed .discover-points,
.bonus-dashboard-card.is-claimed .bonus-icon {
  color: var(--ion-text-color) !important;
}

/* Remove 'inner box' background for bonus card icon */
.bonus-dashboard-card .mission-icon-container {
  background: transparent !important;
  box-shadow: none !important;
  height: 80px; /* Adjust height since internal padding is removed */
}

.bonus-dashboard-card .discover-label {
  padding: 0 8px 12px 8px !important;
}

.pulse-ring {
  position: absolute;
  width: 32px;
  height: 32px;
  border: 2px solid var(--ion-color-carrot);
  border-radius: 50%;
  animation: pulse 2s infinite;
  opacity: 0;
}

@keyframes pulse {
  0% { transform: scale(0.5); opacity: 0; }
  50% { opacity: 0.5; }
  100% { transform: scale(1.5); opacity: 0; }
}

.completion-message {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: rgba(var(--ion-color-carrot-rgb), 0.14);
  padding: 12px;
  border-radius: 12px;
  margin-top: 16px;
  /* inset to line up with the section title and "View all" instead of touching the card's clipped edges */
  margin-left: 14px;
  margin-right: 14px;
  margin-bottom: 6px;
  border: 2px solid var(--ion-color-carrot);
}

.completion-message p {
  margin: 0;
  font-size: var(--hf-text-body);
  font-weight: var(--hf-weight-bold);
  color: var(--ion-text-color);
}

.done-icon { color: var(--ion-color-carrot); }

.completion-message ion-icon {
  font-size: 1.4rem;
}

.modal-completion-info {
  text-align: center;
  padding: 5px;
  color: var(--ion-color-medium);
}

.modal-completion-info p {
  font-weight: var(--hf-weight-bold);
  font-size: var(--hf-text-title);
  color: var(--ion-text-color);
  margin-bottom: 4px;
}

.fade-in {
  animation: fadeIn 0.5s ease-in;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(5px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
