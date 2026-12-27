<template>
  <ion-page>
    <ion-header>
      <app-header :title="$t('store.chats')" :showBack="true" icon="none" />
    </ion-header>

    <ion-content :fullscreen="true">
      <ion-refresher slot="fixed" @ionRefresh="doRefresh($event)">
        <ion-refresher-content />
      </ion-refresher>

      <!-- One inbox for both roles. Selling appears once there is a store or a customer. -->
      <ion-segment v-if="canSell" v-model="tab" color="carrot" class="role-tabs" data-testid="chat-tabs">
        <ion-segment-button value="buying">
          <ion-label>{{ $t('store.chat.buying') }}<span v-if="unread.buying" class="tab-dot" /></ion-label>
        </ion-segment-button>
        <ion-segment-button value="selling">
          <ion-label>{{ $t('store.chat.selling') }}<span v-if="unread.selling" class="tab-dot" /></ion-label>
        </ion-segment-button>
      </ion-segment>

      <!-- Skeleton -->
      <div v-if="loading" class="conv-list">
        <div v-for="n in 4" :key="n" class="conv-card skeleton-card">
          <ion-skeleton-text animated style="width: 44px; height: 44px; border-radius: 50%;" />
          <div class="conv-body">
            <ion-skeleton-text animated style="width: 60%; height: 14px;" />
            <ion-skeleton-text animated style="width: 80%; height: 12px; margin-top: 6px;" />
          </div>
        </div>
      </div>

      <template v-else>
        <div class="conv-list">
          <div v-for="conv in shown" :key="conv.id" class="conv-card" data-testid="chat-row" @click="openChat(conv.id)">
            <div class="conv-avatar">
              <img v-if="conv.other.image" :src="conv.other.image" alt="" class="store-logo-img" />
              <ion-icon v-else :icon="personCircleOutline" />
              <div v-if="conv.unread > 0" class="unread-dot-modern"></div>
            </div>
            <div class="conv-body">
              <div class="conv-top">
                <span class="conv-name">{{ conv.other.name }}</span>
                <span class="conv-time">{{ formatTime(conv.last_message_at) }}</span>
              </div>
              <div class="conv-bottom">
                <p :class="['conv-preview', { 'unread': conv.unread > 0 }]">{{ conv.last_message || $t('store.chat.noMessages') }}</p>
                <span v-if="conv.unread > 0" class="unread-count-label">{{ conv.unread }}</span>
              </div>
              <div v-if="conv.store_products" class="conv-product-tag">
                📦 {{ localized(conv.store_products.name_zh, conv.store_products.name) }}
              </div>
            </div>
            <button type="button" class="archive-btn" :aria-label="showArchived ? $t('store.chat.unarchive') : $t('store.chat.archive')" @click.stop="setArchived(conv, !showArchived)">
              <ion-icon :icon="showArchived ? arrowUndoOutline : archiveOutline" />
            </button>
          </div>
        </div>

        <!-- Empty -->
        <div v-if="shown.length === 0" class="empty-state">
          <ion-icon :icon="showArchived ? archiveOutline : chatbubblesOutline" class="empty-icon" />
          <p>{{ showArchived ? $t('store.chat.noArchived') : $t('store.chat.noConversations') }}</p>
        </div>

        <div v-if="showArchived || archivedCount" class="archive-switch">
          <ion-button fill="clear" color="medium" size="small" data-testid="chat-archived" @click="showArchived = !showArchived">
            <ion-icon :icon="showArchived ? chatbubblesOutline : archiveOutline" slot="start" />
            {{ showArchived ? $t('store.chat.backToChats') : $t('store.chat.archived', { n: archivedCount }) }}
          </ion-button>
        </div>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  IonPage, IonHeader, IonContent, IonIcon, IonButton, IonLabel, IonSegment, IonSegmentButton,
  IonRefresher, IonRefresherContent, IonSkeletonText,
  onIonViewWillEnter, toastController
} from '@ionic/vue'
import { personCircleOutline, chatbubblesOutline, archiveOutline, arrowUndoOutline } from 'ionicons/icons'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { useI18n } from 'vue-i18n'
import AppHeader from '@/components/AppHeader.vue'
import { supabase } from '@/plugins/supabaseClient'
import { getManagedStores } from '@/services/MarketplaceService'

type Role = 'buying' | 'selling'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const loading = ref(true)
const conversations = ref<any[]>([])
const hasStore = ref(false)
const tab = ref<Role>(route.query.tab === 'selling' ? 'selling' : 'buying')
const showArchived = ref(false)

const inTab = computed(() => conversations.value.filter(c => c.role === tab.value))
const shown = computed(() => inTab.value.filter(c => c.archived === showArchived.value))
const archivedCount = computed(() => inTab.value.filter(c => c.archived).length)
const canSell = computed(() => hasStore.value || conversations.value.some(c => c.role === 'selling'))
const unread = computed(() => ({
  buying: conversations.value.some(c => c.role === 'buying' && !c.archived && c.unread > 0),
  selling: conversations.value.some(c => c.role === 'selling' && !c.archived && c.unread > 0),
}))

watch(tab, () => { showArchived.value = false })
watch(() => route.query.tab, (wanted) => { if (wanted === 'selling' || wanted === 'buying') tab.value = wanted })

function localized(zh: string | null | undefined, en: string | null | undefined): string {
  if (locale.value === 'zh') return zh || en || ''
  return en || zh || ''
}

function formatTime(d: string) {
  if (!d) return ''
  const date = new Date(d)
  const now = new Date()
  const diffHrs = (now.getTime() - date.getTime()) / (1000 * 60 * 60)
  if (diffHrs < 24 && date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
  }
  if (diffHrs < 48) return t('store.chat.yesterday')
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

async function fetchConversations(silent = false) {
  if (!silent) loading.value = true
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) {
    loading.value = false
    return
  }
  const uid = session.user.id
  const { data } = await supabase
    .from('store_chat_conversations')
    .select('*, store_products(name, name_zh), merchant_stores(name, logo_url)')
    .or(`buyer_id.eq.${uid},store_user_id.eq.${uid}`)
    .order('last_message_at', { ascending: false })

  const rows = (data || []) as any[]
  const buyerIds = [...new Set(rows.filter(c => c.store_user_id === uid).map(c => c.buyer_id))]
  const { data: profiles } = buyerIds.length
    ? await supabase.from('user_profiles').select('id, display_name, avatar_url').in('id', buyerIds)
    : { data: [] as any[] }
  const buyers = new Map((profiles || []).map((p: any) => [p.id, p]))

  conversations.value = rows.map(c => {
    const selling = c.store_user_id === uid && c.buyer_id !== uid
    const buyer: any = buyers.get(c.buyer_id)
    return {
      ...c,
      role: (selling ? 'selling' : 'buying') as Role,
      unread: (selling ? c.store_unread : c.buyer_unread) || 0,
      archived: !!(selling ? c.store_archived_at : c.buyer_archived_at),
      other: selling
        ? { name: buyer?.display_name || t('store.chat.customer'), image: buyer?.avatar_url || null }
        : { name: c.merchant_stores?.name || t('store.title'), image: c.merchant_stores?.logo_url || null },
    }
  })
  loading.value = false
}

/** Hides a chat from your own list. The other side keeps theirs, and nothing is deleted. */
async function setArchived(conv: any, archived: boolean) {
  const column = conv.role === 'selling' ? 'store_archived_at' : 'buyer_archived_at'
  const { error } = await supabase.from('store_chat_conversations')
    .update({ [column]: archived ? new Date().toISOString() : null }).eq('id', conv.id)
  if (error) {
    const el = await toastController.create({ message: t('marketplace.errors.generic'), duration: 2500, color: 'danger', position: 'bottom' })
    return el.present()
  }
  conv.archived = archived
}

function openChat(conversationId: string) {
  router.push(`/store/chat/${conversationId}`)
}

async function doRefresh(event: any) {
  await fetchConversations()
  event.target.complete()
}

let channel: RealtimeChannel | null = null

function subscribe(userId: string) {
  if (channel) supabase.removeChannel(channel)
  channel = supabase.channel('chat-inbox')
  for (const column of ['buyer_id', 'store_user_id']) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table: 'store_chat_conversations', filter: `${column}=eq.${userId}` }, () => fetchConversations(true))
  }
  channel.subscribe()
}

onIonViewWillEnter(async () => {
  const { data: { session } } = await supabase.auth.getSession()
  if (session) subscribe(session.user.id)
  getManagedStores().then(list => { hasStore.value = list.length > 0 }).catch(() => {})
  await fetchConversations(conversations.value.length > 0)
})

onUnmounted(() => {
  if (channel) supabase.removeChannel(channel)
})
</script>

<style scoped>
.conv-list {
  padding: 8px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.conv-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  background: #ffffff;
  border-radius: 16px;
  padding: 14px 16px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
  cursor: pointer;
  transition: transform 0.15s;
}

.conv-card:active { transform: scale(0.98); }

.unread-dot-modern {
  position: absolute;
  top: 0;
  right: 0;
  width: 12px;
  height: 12px;
  background-color: var(--ion-color-danger);
  border-radius: 50%;
  border: 2px solid #ffffff;
  box-shadow: 0 0 4px rgba(0,0,0,0.2);
  z-index: 2;
}

.conv-preview.unread {
  color: var(--ion-text-color);
  font-weight: 600;
}

.unread-count-label {
  background: var(--ion-color-danger);
  color: #fff;
  font-size: 0.65rem;
  font-weight: 700;
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}

.conv-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--ion-color-light);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  overflow: visible;
  position: relative;
}

.store-logo-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
}

.conv-avatar ion-icon {
  font-size: 32px;
  color: var(--ion-color-medium);
}

.conv-body {
  flex: 1;
  min-width: 0;
}

.conv-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.conv-name {
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--ion-text-color);
}

.conv-time {
  font-size: 0.7rem;
  color: var(--ion-color-medium);
  flex-shrink: 0;
}

.conv-bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 2px;
}

.conv-preview {
  margin: 0;
  font-size: 0.8rem;
  color: var(--ion-color-medium);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.conv-product-tag {
  font-size: 0.7rem;
  color: var(--ion-color-carrot);
  margin-top: 4px;
  font-weight: 500;
}


/* Empty */
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--ion-color-medium);
}

.empty-icon {
  font-size: 64px;
  margin-bottom: 16px;
  opacity: 0.4;
}

/* Skeleton */
.skeleton-card { pointer-events: none; }

/* Dark mode */
.ion-palette-dark .conv-card {
  background: var(--ion-color-step-100, #1e1e1e);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}
.role-tabs { padding: 8px 16px 0; }
.tab-dot { display: inline-block; width: 8px; height: 8px; margin-left: 6px; border-radius: 50%; background: var(--ion-color-danger); vertical-align: middle; }
.archive-btn { flex-shrink: 0; align-self: center; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 50%; background: transparent; color: var(--ion-color-medium); font-size: 18px; }
.archive-switch { text-align: center; padding-bottom: 24px; }
</style>
