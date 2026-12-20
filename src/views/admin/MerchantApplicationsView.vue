<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header 
        :title="$t('admin.merchant.title')" 
        show-back 
        back-route="/profile" 
      />
    </ion-header>

    <ion-content class="ion-padding">
      <div class="admin-container">
        <div v-if="loading" class="ion-text-center ion-padding">
          <ion-spinner name="crescent" color="carrot" />
        </div>

        <template v-else>
          <div v-if="applications.length === 0" class="empty-state fade-in">
            <ion-icon :icon="checkmarkCircleOutline" size="large" color="success" />
            <h3>{{ $t('admin.merchant.noPending') }}</h3>
          </div>

          <div v-else class="applications-list">
            <ion-card 
              v-for="app in applications" 
              :key="app.id" 
              class="application-card fade-in"
            >
              <ion-card-header>
                <div class="card-title-row">
                  <ion-card-title>{{ app.store_name }}</ion-card-title>
                  <ion-badge color="warning">{{ $t('admin.merchant.status.pending') }}</ion-badge>
                </div>
                <div class="badge-row">
                  <ion-badge color="medium" :data-testid="'type-' + app.id">{{ $t('merchant.register.type.' + (app.seller_type || 'business')) }}</ion-badge>
                  <ion-badge v-if="contactState(app) === 'overdue'" color="danger" :data-testid="'overdue-' + app.id">{{ $t('admin.merchant.overdue', { h: waitingHours(app) }) }}</ion-badge>
                  <ion-badge v-else-if="contactState(app) === 'waiting'" color="warning">{{ $t('admin.merchant.waiting', { h: waitingHours(app) }) }}</ion-badge>
                  <ion-badge v-else color="success">{{ $t('admin.merchant.contacted') }}</ion-badge>
                </div>
                <ion-card-subtitle v-if="app.store_name_zh">{{ app.store_name_zh }}</ion-card-subtitle>
              </ion-card-header>

              <ion-card-content>
                <div class="info-grid">
                  <div class="info-item">
                    <label>{{ $t('admin.merchant.fields.phone') }}</label>
                    <p><a :href="'tel:' + app.contact_phone">{{ app.contact_phone }}</a></p>
                  </div>
                  <div class="info-item" v-if="app.line_id">
                    <label>LINE</label>
                    <p>{{ app.line_id }}</p>
                  </div>
                  <div class="info-item" v-if="app.community_id">
                    <label>{{ $t('admin.merchant.fields.community') }}</label>
                    <p>{{ communityNames[app.community_id] || app.community_id }}</p>
                  </div>
                  <div class="info-item" v-if="app.seller_type === 'home'">
                    <label>{{ $t('admin.merchant.fields.declaration') }}</label>
                    <p>{{ app.self_declared_at ? new Date(app.self_declared_at).toLocaleDateString() : '-' }}</p>
                  </div>
                  <div class="info-item" v-if="app.unified_business_number">
                    <label>{{ $t('admin.merchant.fields.ubn') }}</label>
                    <p>{{ app.unified_business_number }}</p>
                  </div>
                  <div class="info-item full-width">
                    <label>{{ $t('admin.merchant.fields.address') }}</label>
                    <p>{{ app.store_address || $t('common.notProvided') }}</p>
                  </div>
                  <div class="info-item full-width">
                    <label>{{ $t('admin.merchant.fields.description') }}</label>
                    <p class="description">{{ app.store_description }}</p>
                  </div>
                </div>

                <div v-if="notes[app.id!]?.note" class="note-box" :data-testid="'note-' + app.id">
                  <label>{{ $t('admin.merchant.fields.note') }}</label>
                  <p>{{ notes[app.id!]?.note }}</p>
                </div>

                <div class="action-buttons ion-margin-top">
                  <ion-button fill="outline" color="medium" class="action-btn" @click="markContacted(app)" v-if="contactState(app) !== 'contacted'" :data-testid="'contacted-' + app.id">
                    {{ $t('admin.merchant.markContacted') }}
                  </ion-button>
                  <ion-button fill="outline" color="medium" class="action-btn" @click="editNote(app)" :data-testid="'edit-note-' + app.id">
                    {{ $t('admin.merchant.addNote') }}
                  </ion-button>
                </div>
                <div class="action-buttons ion-margin-top">
                  <ion-button 
                    fill="outline" 
                    color="danger" 
                    @click="handleReject(app)"
                    class="action-btn"
                  >
                    {{ $t('admin.merchant.reject') }}
                  </ion-button>
                  <ion-button 
                    color="success" 
                    @click="handleApprove(app)"
                    class="action-btn"
                  >
                    {{ $t('admin.merchant.approve') }}
                  </ion-button>
                </div>
              </ion-card-content>
            </ion-card>
          </div>
        </template>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { 
  IonPage, IonHeader, IonContent, IonSpinner, 
  IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent,
  IonBadge, IonButton, IonIcon, alertController, toastController
} from '@ionic/vue'
import { checkmarkCircleOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import { MerchantService, type MerchantApplication, type ApplicationNote } from '@/services/MerchantService'
import { ActivityLogService } from '@/services/ActivityLogService'

import { useI18n } from 'vue-i18n'
const { t } = useI18n()

const loading = ref(true)
const applications = ref<MerchantApplication[]>([])
const notes = ref<Record<string, ApplicationNote>>({})
const communityNames = ref<Record<string, string>>({})

// The team promises first contact within 48 hours of the application.
const PROMISE_HOURS = 48
function waitingHours(app: MerchantApplication) {
  return Math.max(0, Math.floor((Date.now() - new Date(app.created_at ?? Date.now()).getTime()) / 3_600_000))
}
function contactState(app: MerchantApplication): 'contacted' | 'overdue' | 'waiting' {
  if (notes.value[app.id!]?.contacted_at) return 'contacted'
  return waitingHours(app) >= PROMISE_HOURS ? 'overdue' : 'waiting'
}

async function markContacted(app: MerchantApplication) {
  try {
    await MerchantService.saveApplicationNote(app.id!, { contacted_at: new Date().toISOString() })
    await loadExtras()
    showToast(t('admin.merchant.contactedSaved'), 'success')
  } catch {
    showToast(t('common.error'), 'danger')
  }
}

async function editNote(app: MerchantApplication) {
  const alert = await alertController.create({
    header: t('admin.merchant.fields.note'),
    message: t('admin.merchant.noteHint'),
    inputs: [{ name: 'note', type: 'textarea', value: notes.value[app.id!]?.note ?? '', attributes: { maxlength: 2000 } }],
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      {
        text: t('common.save'),
        handler: async (data) => {
          try {
            await MerchantService.saveApplicationNote(app.id!, { note: (data.note ?? '').trim() || null })
            await loadExtras()
          } catch {
            showToast(t('common.error'), 'danger')
          }
        }
      }
    ]
  })
  await alert.present()
}

async function loadExtras() {
  notes.value = await MerchantService.getApplicationNotes(applications.value.map(a => a.id!))
  communityNames.value = await MerchantService.getCommunityNames(
    applications.value.map(a => a.community_id).filter((id): id is string => !!id))
}

async function fetchApplications() {
  loading.value = true
  try {
    applications.value = await MerchantService.getPendingApplications()
    await loadExtras()
  } catch (error) {
    showToast(t('common.error'), 'danger')
  } finally {
    loading.value = false
  }
}

async function handleApprove(app: MerchantApplication) {
  const alert = await alertController.create({
    header: t('admin.merchant.confirmApprove'),
    message: t('admin.merchant.confirmApproveMsg', { name: app.store_name }),
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { 
        text: t('admin.merchant.approve'), 
        handler: async () => {
          try {
            await MerchantService.updateApplicationStatus(app.id!, 'approved')
            showToast(t('admin.merchant.approveSuccess'), 'success')
            fetchApplications()
          } catch (error) {
            showToast(t('admin.merchant.approveFailed'), 'danger')
          }
        }
      }
    ]
  })
  await alert.present()
}

async function handleReject(app: MerchantApplication) {
  const alert = await alertController.create({
    header: t('admin.merchant.confirmReject'),
    message: t('admin.merchant.confirmRejectMsg'),
    inputs: [
      {
        name: 'reason',
        type: 'textarea',
        placeholder: t('admin.merchant.reasonPlaceholder')
      }
    ],
    buttons: [
      { text: t('common.cancel'), role: 'cancel' },
      { 
        text: t('admin.merchant.reject'), 
        handler: async (data) => {
          if (!data.reason) {
            showToast(t('admin.merchant.reasonRequired'), 'warning')
            return false
          }
          try {
            await MerchantService.updateApplicationStatus(app.id!, 'rejected', data.reason)
            showToast(t('admin.merchant.rejectSuccess'), 'medium')
            fetchApplications()
          } catch (error) {
            showToast(t('admin.merchant.rejectFailed'), 'danger')
          }
        }
      }
    ]
  })
  await alert.present()
}

async function showToast(message: string, color: string) {
  const toast = await toastController.create({
    message,
    duration: 2000,
    color,
    position: 'bottom'
  })
  await toast.present()
}

onMounted(() => {
  fetchApplications()
  ActivityLogService.log('merchant_admin_view_applications')
})
</script>

<style scoped>
.admin-container {
  max-width: 800px;
  margin: 0 auto;
}

.application-card {
  border-radius: var(--radius-lg);
  margin-bottom: 16px;
  box-shadow: var(--card-shadow);
}

.card-title-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.badge-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.note-box { margin-top: 12px; padding: 10px 12px; border-radius: 12px; background: rgba(128, 128, 128, 0.1); }
.note-box label { display: block; font-size: 0.7rem; color: var(--ion-color-medium); text-transform: uppercase; font-weight: 700; margin-bottom: 4px; }
.note-box p { margin: 0; font-size: 0.9rem; white-space: pre-wrap; }
.info-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  margin-bottom: 8px;
}

.info-item label {
  display: block;
  font-size: 0.7rem;
  color: var(--ion-color-medium);
  text-transform: uppercase;
  font-weight: 700;
  margin-bottom: 4px;
}

.info-item p {
  margin: 0;
  font-weight: 600;
  color: var(--ion-color-dark);
}

.full-width {
  grid-column: span 2;
}

.description {
  font-size: 0.9rem;
  line-height: 1.4;
  white-space: pre-wrap;
}

.action-buttons {
  display: flex;
  gap: 12px;
}

.action-btn {
  flex: 1;
  --border-radius: 12px;
  font-weight: 700;
}

.empty-state {
  text-align: center;
  padding: 60px 20px;
}

.empty-state h3 {
  color: var(--ion-color-medium);
  font-weight: 600;
  margin-top: 16px;
}

.fade-in {
  animation: fadeIn 0.4s ease-out;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
</style>
