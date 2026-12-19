<template>
  <!-- Bank account (for bank-transfer orders) -->
  <section class="settings-group">
    <div class="group-header">
      <h3 class="group-title">🏦 {{ $t('marketplace.bank.title') }}</h3>
      <p class="group-subtitle">{{ $t('marketplace.bank.subtitle') }}</p>
    </div>
    <div class="card-item">
      <div v-if="loadingBank" class="ion-text-center ion-padding"><ion-spinner name="dots" /></div>
      <template v-else>
        <div class="field-group">
          <label>{{ $t('marketplace.bank.bankCode') }} *</label>
          <ion-input v-model="bank.bankCode" inputmode="numeric" :maxlength="3" placeholder="822" class="premium-input" />
        </div>
        <div class="field-group bordered">
          <label>{{ $t('marketplace.bank.bankName') }}</label>
          <ion-input v-model="bank.bankName" :maxlength="60" class="premium-input" />
        </div>
        <div class="field-group bordered">
          <label>{{ $t('marketplace.bank.branch') }}</label>
          <ion-input v-model="bank.branchName" :maxlength="60" class="premium-input" />
        </div>
        <div class="field-group bordered">
          <label>{{ $t('marketplace.bank.accountName') }} *</label>
          <ion-input v-model="bank.accountName" :maxlength="80" class="premium-input" />
        </div>
        <div class="field-group bordered">
          <label>{{ $t('marketplace.bank.accountNumber') }} *</label>
          <ion-input v-model="bank.accountNumber" inputmode="numeric" :maxlength="24" class="premium-input" />
        </div>
        <p class="hint">{{ $t('marketplace.bank.privacy') }}</p>
        <div class="row-actions">
          <ion-button size="small" color="carrot" class="black-text" :disabled="savingBank" @click="saveBank">
            <ion-spinner v-if="savingBank" name="crescent" slot="start" />
            {{ $t('marketplace.bank.save') }}
          </ion-button>
          <ion-button v-if="hasBank" size="small" fill="outline" color="danger" :disabled="savingBank" @click="removeBank">
            {{ $t('marketplace.bank.remove') }}
          </ion-button>
        </div>
      </template>
    </div>
  </section>

  <!-- Group link (LINE / WhatsApp / Telegram) -->
  <section class="settings-group">
    <div class="group-header">
      <h3 class="group-title">💬 {{ $t('marketplace.group.title') }}</h3>
      <p class="group-subtitle">{{ $t('marketplace.group.subtitle') }}</p>
    </div>
    <div class="card-item">
      <div class="field-group">
        <label>{{ $t('marketplace.group.platform') }}</label>
        <ion-select v-model="group.platform" interface="popover" class="premium-input">
          <ion-select-option v-for="p in PLATFORMS" :key="p" :value="p">{{ $t('marketplace.group.platforms.' + p) }}</ion-select-option>
        </ion-select>
      </div>
      <div class="field-group bordered">
        <label>{{ $t('marketplace.group.url') }}</label>
        <ion-input v-model="group.url" type="url" placeholder="https://line.me/ti/g2/..." :maxlength="500" class="premium-input" />
      </div>
      <div class="field-group bordered">
        <label>{{ $t('marketplace.group.label') }}</label>
        <ion-input v-model="group.label" :placeholder="$t('marketplace.group.labelHint')" :maxlength="80" class="premium-input" />
      </div>
      <div class="row-actions">
        <ion-button size="small" color="carrot" class="black-text" :disabled="savingGroup" @click="saveGroup">
          {{ $t('marketplace.group.save') }}
        </ion-button>
        <ion-button v-if="hasGroup" size="small" fill="outline" color="danger" :disabled="savingGroup" @click="removeGroup">
          {{ $t('marketplace.group.remove') }}
        </ion-button>
      </div>
    </div>

    <div v-if="hasGroup" class="card-item requests">
      <h4>{{ $t('marketplace.group.requestsTitle') }} <ion-badge v-if="pendingCount" color="warning">{{ pendingCount }}</ion-badge></h4>
      <p v-if="requests.length === 0" class="hint">{{ $t('marketplace.group.noRequests') }}</p>
      <div v-for="r in requests" :key="r.id" class="request-row">
        <div class="request-info">
          <strong>{{ r.display_name || $t('marketplace.group.someone') }}</strong>
          <span class="request-meta">{{ $t('marketplace.group.state.' + r.status) }} · {{ formatDate(r.created_at) }}</span>
          <span v-if="r.message" class="request-msg">“{{ r.message }}”</span>
        </div>
        <div class="request-actions">
          <template v-if="r.status === 'pending'">
            <ion-button size="small" color="carrot" class="black-text" @click="decide(r.id, 'approved')">{{ $t('marketplace.group.approve') }}</ion-button>
            <ion-button size="small" fill="outline" color="danger" @click="decide(r.id, 'rejected')">{{ $t('marketplace.group.reject') }}</ion-button>
          </template>
          <ion-button v-else-if="r.status === 'approved'" size="small" fill="clear" color="danger" @click="decide(r.id, 'revoked')">{{ $t('marketplace.group.revoke') }}</ion-button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { IonInput, IonButton, IonSpinner, IonSelect, IonSelectOption, IonBadge, toastController, alertController } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { supabase } from '@/plugins/supabaseClient'
import {
  getStorePayout, setStorePayout, getStoreGroupInfo, setStoreGroupLink, decideStoreGroupJoin, marketplaceErrorMessage
} from '@/services/MarketplaceService'

const props = defineProps<{ storeId: string }>()
const emit = defineEmits<{ (e: 'bank-removed'): void }>()
const { t } = useI18n()

const PLATFORMS = ['line', 'whatsapp', 'telegram', 'other']

const loadingBank = ref(true)
const savingBank = ref(false)
const hasBank = ref(false)
const bank = reactive({ bankCode: '', bankName: '', branchName: '', accountName: '', accountNumber: '' })

const savingGroup = ref(false)
const hasGroup = ref(false)
const group = reactive({ platform: 'line', url: '', label: '' })
const requests = ref<any[]>([])
const pendingCount = computed(() => requests.value.filter(r => r.status === 'pending').length)

defineExpose({ hasBank })

async function toast(message: string, color = 'success') {
  const el = await toastController.create({ message, duration: 2500, color, position: 'bottom' })
  el.present()
}

function formatDate(d: string) {
  return new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

async function loadBank() {
  loadingBank.value = true
  try {
    const p = await getStorePayout(props.storeId)
    hasBank.value = !!p
    if (p) Object.assign(bank, { bankCode: p.bank_code, bankName: p.bank_name || '', branchName: p.branch_name || '', accountName: p.account_name, accountNumber: p.account_number })
  } catch (err) {
    console.warn('Payout load failed', err)
  } finally {
    loadingBank.value = false
  }
}

async function saveBank() {
  if (!/^[0-9]{3}$/.test(bank.bankCode.trim())) return toast(t('marketplace.bank.badCode'), 'warning')
  if (!bank.accountName.trim()) return toast(t('marketplace.bank.needName'), 'warning')
  if (!/^[0-9-]{6,24}$/.test(bank.accountNumber.replace(/\s/g, ''))) return toast(t('marketplace.bank.badNumber'), 'warning')
  savingBank.value = true
  try {
    await setStorePayout(props.storeId, { ...bank, accountNumber: bank.accountNumber })
    hasBank.value = true
    toast(t('marketplace.bank.saved'))
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    savingBank.value = false
  }
}

async function removeBank() {
  const alert = await alertController.create({
    header: t('marketplace.bank.removeTitle'),
    message: t('marketplace.bank.removeBody'),
    buttons: [{ text: t('marketplace.orders.keep'), role: 'cancel' }, { text: t('marketplace.bank.remove'), role: 'destructive' }],
  })
  await alert.present()
  if ((await alert.onDidDismiss()).role !== 'destructive') return
  savingBank.value = true
  try {
    await setStorePayout(props.storeId, { bankCode: '000', accountName: '-', accountNumber: null })
    hasBank.value = false
    Object.assign(bank, { bankCode: '', bankName: '', branchName: '', accountName: '', accountNumber: '' })
    emit('bank-removed')
    toast(t('marketplace.bank.removed'))
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    savingBank.value = false
  }
}

async function loadGroup() {
  try {
    const info = await getStoreGroupInfo(props.storeId)
    hasGroup.value = !!info?.has_group
    if (info?.has_group) Object.assign(group, { platform: info.platform || 'line', url: info.url || '', label: info.label || '' })
    if (hasGroup.value) await loadRequests()
  } catch (err) {
    console.warn('Group link load failed', err)
  }
}

async function loadRequests() {
  const { data, error } = await supabase
    .from('store_group_join_requests')
    .select('id, user_id, status, message, created_at')
    .eq('store_id', props.storeId)
    .in('status', ['pending', 'approved'])
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) return
  const rows = data || []
  const ids = [...new Set(rows.map(r => r.user_id))]
  const names: Record<string, string> = {}
  if (ids.length) {
    const { data: profiles } = await supabase.from('user_profiles').select('id, display_name').in('id', ids)
    for (const p of profiles || []) names[p.id] = p.display_name
  }
  requests.value = rows.map(r => ({ ...r, display_name: names[r.user_id] || null }))
}

async function saveGroup() {
  const url = group.url.trim()
  if (!/^https:\/\/\S+$/.test(url)) return toast(t('marketplace.group.badUrl'), 'warning')
  savingGroup.value = true
  try {
    await setStoreGroupLink(props.storeId, group.platform, url, group.label.trim())
    hasGroup.value = true
    await loadRequests()
    toast(t('marketplace.group.saved'))
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    savingGroup.value = false
  }
}

async function removeGroup() {
  savingGroup.value = true
  try {
    await setStoreGroupLink(props.storeId, group.platform, null)
    hasGroup.value = false
    group.url = ''
    group.label = ''
    toast(t('marketplace.group.removed'))
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  } finally {
    savingGroup.value = false
  }
}

async function decide(id: string, decision: 'approved' | 'rejected' | 'revoked') {
  try {
    await decideStoreGroupJoin(id, decision)
    await loadRequests()
  } catch (err) {
    toast(marketplaceErrorMessage(err), 'danger')
  }
}

onMounted(() => {
  loadBank()
  loadGroup()
})
</script>

<style scoped>
/* Same look as the store settings page (its styles are scoped, so they are repeated here). */
.settings-group { padding: 0 16px; margin-bottom: 24px; }
.group-header { margin-bottom: 12px; padding-left: 8px; }
.group-title { font-size: 0.9rem; font-weight: 700; color: var(--ion-color-medium); text-transform: uppercase; margin: 0 0 12px 8px; letter-spacing: 0.8px; }
.group-subtitle { font-size: 0.8rem; color: var(--ion-color-medium); margin: 4px 0 0; }
.card-item { background: var(--ion-card-background, #fff); border-radius: 18px; box-shadow: var(--card-shadow); margin-bottom: 16px; overflow: hidden; }
.field-group { padding: 16px; }
.field-group label { display: block; font-size: 0.75rem; font-weight: 700; color: var(--ion-color-carrot); margin-bottom: 6px; text-transform: uppercase; }
.premium-input { --padding-start: 0; --padding-end: 0; --padding-top: 4px; --padding-bottom: 4px; font-size: 1rem; font-weight: 600; --placeholder-color: var(--ion-color-step-400); }
.bordered { border-top: 1px solid rgba(0, 0, 0, 0.05); }
.hint { font-size: 0.78rem; color: var(--ion-color-medium); margin: 8px 16px; }
.row-actions { display: flex; gap: 8px; padding: 4px 12px 12px; flex-wrap: wrap; }
.black-text { --color: #000; font-weight: 700; }
.requests { margin-top: 12px; padding: 12px; }
.requests h4 { margin: 0 0 8px; font-size: 0.92rem; font-weight: 700; display: flex; align-items: center; gap: 6px; }
.request-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 0; border-top: 1px solid rgba(0, 0, 0, 0.05); }
.request-info { display: flex; flex-direction: column; min-width: 0; }
.request-meta { font-size: 0.75rem; color: var(--ion-color-medium); }
.request-msg { font-size: 0.8rem; color: var(--ion-text-color); overflow-wrap: anywhere; }
.request-actions { display: flex; gap: 4px; flex-shrink: 0; }
.ion-palette-dark .bordered, .ion-palette-dark .request-row { border-color: rgba(255, 255, 255, 0.08); }
</style>
