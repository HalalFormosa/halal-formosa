<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <app-header :title="community?.name || $t('events.community.title')" show-back back-route="/home" icon="none" />
    </ion-header>

    <ion-content class="ion-padding">
      <div v-if="loading" class="center"><ion-spinner name="crescent" color="carrot" /></div>
      <div v-else-if="!community" class="empty" data-testid="community-missing">
        <h3>{{ $t('events.community.notFound') }}</h3>
      </div>

      <div v-else class="wrap">
        <div class="hero">
          <img v-if="community.logo_url" :src="community.logo_url" class="logo" alt="" />
          <span v-else class="logo letter">{{ community.name.slice(0, 1).toUpperCase() }}</span>
          <h1>{{ community.name }}</h1>
          <p class="meta">
            <span v-if="community.is_managed" class="badge" data-testid="verified-badge">{{ $t('events.community.verified') }}</span>
            {{ $t(`events.type.${community.type}`) }}<template v-if="community.city"> · {{ community.city }}</template>
            <template v-if="community.campus"> · {{ community.campus }}</template>
          </p>
          <p v-if="community.teacher_name" class="meta">{{ $t('events.community.teacher', { name: community.teacher_name }) }}</p>
          <p class="count">{{ $t('events.community.followers', { n: community.follower_count }) }}</p>
          <p v-if="community.public_viewers_30d" class="viewers" data-testid="community-viewers">{{ $t('events.community.viewers', { n: community.public_viewers_30d }) }}</p>

          <div class="actions">
            <ion-button
              :color="community.is_following ? 'medium' : 'carrot'" :fill="community.is_following ? 'outline' : 'solid'"
              mode="md" :disabled="busy" data-testid="follow-btn" @click="toggleFollow"
            >
              {{ community.is_following ? $t('events.community.following') : $t('events.community.follow') }}
            </ion-button>
            <ion-button
              v-if="community.is_following" :color="notifyOn ? 'carrot' : 'medium'" :fill="notifyOn ? 'solid' : 'outline'"
              mode="md" :disabled="busy" class="bell-btn" data-testid="bell-btn"
              :aria-label="notifyOn ? $t('events.community.notifyOn') : $t('events.community.notifyOff')" @click="toggleBell"
            >
              <ion-icon slot="icon-only" :icon="notifyOn ? notifications : notificationsOutline" />
            </ion-button>
            <ion-button v-if="community.can_manage" color="carrot" fill="outline" mode="md" data-testid="manage-btn" @click="router.push(`/community/${community.slug}/manage`)">
              {{ $t('events.community.manage') }}
            </ion-button>
          </div>
        </div>

        <p v-if="community.about" class="about">{{ community.about }}</p>

        <div v-if="community.languages.length" class="chips">
          <span v-for="l in community.languages" :key="l" class="chip">{{ $t(`events.language.${l}`, l) }}</span>
        </div>

        <button v-if="community.partner" type="button" class="partner" data-testid="community-partner" @click="pushOrBack(router, `/partner/${community.partner.id}`)">
          <img v-if="community.partner.logo_url" :src="community.partner.logo_url" class="partner-logo" alt="" />
          <span class="partner-text"><small>{{ $t('events.community.officialPartner') }}</small><b>{{ community.partner.name }}</b></span>
          <ion-icon :icon="chevronForward" class="partner-chev" aria-hidden="true" />
        </button>

        <div class="links">
          <a v-if="community.instagram_url" :href="community.instagram_url" target="_blank" rel="noopener" @click="track('instagram')">Instagram</a>
          <a v-if="community.facebook_url" :href="community.facebook_url" target="_blank" rel="noopener" @click="track('facebook')">Facebook</a>
          <a v-if="community.line_url" :href="community.line_url" target="_blank" rel="noopener" @click="track('line')">LINE</a>
          <a v-if="community.website" :href="community.website" target="_blank" rel="noopener" @click="track('website')">{{ $t('events.apply.website') }}</a>
        </div>
        <community-posts-row :community-id="community.id" />
        <component :is="learnSection" :community-id="community.id" :slug="community.slug" :can-manage="community.can_manage" />

        <div v-if="!community.can_manage && !community.is_managed" class="claim" data-testid="claim-card">
          <template v-if="community.my_claim_status === 'pending'">
            <strong>{{ $t('events.claim.pendingTitle') }}</strong>
            <span>{{ $t('events.claim.pendingBody') }}</span>
          </template>
          <template v-else>
            <strong>{{ $t('events.claim.cardTitle') }}</strong>
            <span>{{ $t('events.claim.cardBody') }}</span>
            <ion-button size="small" color="carrot" fill="outline" mode="md" data-testid="claim-btn" @click="router.push(`/community/${community.slug}/claim`)">{{ $t('events.claim.cta') }}</ion-button>
          </template>
        </div>
        <p class="note">{{ $t('events.community.noChat') }}</p>

        <p class="section">{{ $t('events.community.upcoming') }}</p>
        <p v-if="!events.length" class="muted" data-testid="community-no-events">{{ $t('events.community.noEvents') }}</p>
        <div v-for="e in events" :key="e.id" class="event" :data-testid="`event-${e.id}`">
          <strong>{{ e.title }}</strong>
          <span class="when">{{ formatEventWhen(e.starts_at, e.ends_at, locale) }}</span>
          <!-- The venue opens its place page when it is a listed place, otherwise Google Maps (coordinates, or a search by the venue text) -->
          <component
            :is="e.location_id ? 'router-link' : venueMapsUrl(e) ? 'a' : 'span'" v-if="e.venue_text"
            class="where" :data-testid="`event-venue-${e.id}`"
            v-bind="e.location_id ? { to: `/place/${e.location_id}` } : venueMapsUrl(e) ? { href: venueMapsUrl(e), target: '_blank', rel: 'noopener' } : {}"
          >
            <ion-icon :icon="locationOutline" class="pin" aria-hidden="true" />
            <span class="address">
              {{ e.venue_text }}
              <b v-if="e.location_id || venueMapsUrl(e)">{{ $t(e.location_id ? 'events.member.viewPlace' : 'events.member.openMaps') }}</b>
            </span>
          </component>
          <span class="tags">
            <span v-if="e.category !== 'other'" class="chip">{{ $t(`events.category.${e.category}`) }}</span>
            <span class="chip">{{ $t(`events.audience.${e.audience}`) }}</span>
            <span class="chip">{{ $t(`events.food.${e.food}`) }}</span>
            <span v-if="e.fee_text" class="chip">{{ e.fee_text }}</span>
          </span>
          <span v-if="e.prayer_break" class="prayer">🕌 {{ e.prayer_break }}</span>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import CommunityLearnSection from '@/learn/CommunityLearnSection.vue'
import { ref, defineAsyncComponent } from 'vue'
// PREVIEW ONLY: /dev/komunitas/:slug shows sample courses. A release build always uses the real section.
const learnSection = (import.meta.env.DEV || import.meta.env.VITE_PARTNER_PREVIEW === '1') && window.location.pathname.startsWith('/dev/komunitas/')
  ? defineAsyncComponent(() => import('@/dev/CommunityLearnSection.vue'))
  : CommunityLearnSection
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { IonPage, IonHeader, IonContent, IonButton, IonIcon, IonSpinner, alertController, toastController, onIonViewWillEnter } from '@ionic/vue'
import { chevronForward, locationOutline, notifications, notificationsOutline } from 'ionicons/icons'
import AppHeader from '@/components/AppHeader.vue'
import CommunityPostsRow from '@/components/events/CommunityPostsRow.vue'
import { EventsService } from '@/services/EventsService'
import { ensurePushPermission } from '@/composables/usePushPermission'
import { formatEventWhen, useEventsUi } from '@/composables/useEventsUi'
import { supabase } from '@/plugins/supabaseClient'
import { venueMapsUrl } from '@/utils/mapsLink'
import type { CommunityLinkKind, CommunityPage, EventListItem } from '@/types/Events'

const route = useRoute()
const router = useRouter()
const { locale, t } = useI18n()
const { showError } = useEventsUi()

const community = ref<CommunityPage | null>(null)
const events = ref<EventListItem[]>([])
const loading = ref(true)
const busy = ref(false)
const notifyOn = ref(false)

async function load() {
  try {
    community.value = await EventsService.getCommunity(String(route.params.slug))
    if (community.value) {
      // anonymous reach numbers for the organizers; managers and admins are not counted on the server
      notifyOn.value = community.value.is_following ? await EventsService.getCommunityNotify(community.value.id) : false
      if (!community.value.can_manage) EventsService.recordCommunityView(community.value.id)
      events.value = await EventsService.listEvents({ communityId: community.value.id, to: new Date(Date.now() + 60 * 86400000).toISOString() })
    }
  } catch (e) {
    await showError(e)
  } finally {
    loading.value = false
  }
}
onIonViewWillEnter(load)

/** One tap on a link of this page, counted for the organizers (anonymous). */
function track(kind: CommunityLinkKind) {
  if (community.value && !community.value.can_manage) EventsService.recordCommunityClick(community.value.id, kind)
}

/** Following alone sends nothing. Right after a follow we ask once whether to turn the bell on. */
async function askToNotify() {
  if (!community.value) return
  const name = community.value.name
  const alert = await alertController.create({
    header: t('events.community.askTitle'),
    message: t('events.community.askBody', { name }),
    buttons: [
      { text: t('events.community.askNo'), role: 'cancel' },
      { text: t('events.community.askYes'), role: 'confirm' },
    ],
  })
  await alert.present()
  const { role } = await alert.onDidDismiss()
  if (role === 'confirm') await setBell(true)
}

async function setBell(on: boolean) {
  if (!community.value) return
  try {
    if (on) {
      const perm = await ensurePushPermission()
      if (perm === 'denied') {
        const toast = await toastController.create({ message: t('events.community.permissionDenied'), duration: 4000, position: 'bottom' })
        await toast.present()
        return
      }
    }
    await EventsService.setCommunityNotify(community.value.id, on)
    notifyOn.value = on
  } catch (e) {
    await showError(e)
  }
}

async function toggleBell() {
  if (!community.value || busy.value) return
  busy.value = true
  try { await setBell(!notifyOn.value) } finally { busy.value = false }
}

async function toggleFollow() {
  if (!community.value || busy.value) return
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) { router.push({ path: '/login', query: { redirect: route.fullPath } }); return }
  busy.value = true
  try {
    if (community.value.is_following) {
      await EventsService.unfollow(community.value.id)
      community.value.is_following = false
      notifyOn.value = false
      community.value.follower_count = Math.max(0, community.value.follower_count - 1)
    } else {
      await EventsService.follow(community.value.id)
      community.value.is_following = true
      community.value.follower_count += 1
      busy.value = false
      await askToNotify()
    }
  } catch (e) {
    await showError(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.center { display: flex; justify-content: center; padding: 40px 0; }
.empty { text-align: center; padding: 40px 0; color: var(--ion-color-medium); }
.wrap { max-width: 560px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; padding-bottom: 32px; }
.hero { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.logo { width: 76px; height: 76px; border-radius: 22px; object-fit: cover; }
.logo.letter { background: var(--ion-color-carrot); color: #000; font-size: 2rem; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; }
.hero h1 { margin: 8px 0 0; font-size: 1.35rem; font-weight: 800; }
.meta { display: block; margin: 0; width: 100%; max-width: 100%; white-space: normal; overflow-wrap: anywhere; line-height: 1.4; color: var(--ion-color-medium); font-size: 0.85rem; }
.badge { display: block; width: fit-content; margin: 0 auto 4px; white-space: nowrap; overflow-wrap: normal; padding: 2px 9px; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font-size: 0.7rem; font-weight: 800; }
.claim { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin: 10px 0; padding: 12px 14px; border-radius: 16px; border: 1px dashed rgba(var(--ion-color-carrot-rgb), 0.6); font-size: 0.85rem; }
.claim span { color: var(--ion-color-medium); }
.partner { display: flex; align-items: center; gap: 10px; width: 100%; margin: 4px 0 2px; padding: 10px 12px; border-radius: 14px; border: 1px solid var(--card-border, rgba(127, 127, 127, 0.25)); background: var(--card-inner-bg, transparent); color: inherit; font: inherit; text-align: left; cursor: pointer; }
.partner-logo { flex: 0 0 36px; width: 36px; height: 36px; border-radius: 10px; object-fit: contain; background: #fff; }
.partner-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.partner-text small { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: var(--ion-color-carrot); }
.partner-text b { font-size: 0.9rem; overflow-wrap: anywhere; }
.partner-chev { flex: 0 0 auto; color: var(--ion-color-medium); }
.viewers { display: block; margin: -4px 0 6px; font-size: 0.75rem; color: var(--ion-color-medium); }
.count { margin: 2px 0 6px; font-size: 0.82rem; font-weight: 600; }
.actions { display: flex; gap: 8px; }
.bell-btn { --padding-start: 12px; --padding-end: 12px; }
.about { margin: 6px 0 0; line-height: 1.5; white-space: pre-line; }
.chips, .tags { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { padding: 3px 10px; border-radius: 999px; background: rgba(var(--ion-color-carrot-rgb), 0.12); font-size: 0.74rem; font-weight: 600; }
.links { display: flex; gap: 14px; flex-wrap: wrap; }
.links a { color: var(--ion-color-carrot-shade, var(--ion-color-carrot)); font-weight: 700; font-size: 0.88rem; }
.note, .muted { margin: 0; color: var(--ion-color-medium); font-size: 0.78rem; }
.section { margin: 14px 0 0; font-size: 0.74rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.event { display: flex; flex-direction: column; gap: 3px; padding: 12px; border-radius: 16px; border: 1px solid rgba(127, 127, 127, 0.18); background: var(--ion-card-background, #fff); }
.when { font-size: 0.82rem; font-weight: 600; }
.where { display: flex; align-items: flex-start; gap: 6px; font-size: 0.8rem; color: var(--ion-color-medium); text-decoration: none; }
.where .pin { flex: none; width: 1.1rem; height: 1.1rem; margin-top: 1px; font-size: 1.1rem; color: var(--hf-carrot-text, var(--ion-color-carrot)); }
.where .address { min-width: 0; overflow-wrap: anywhere; line-height: 1.4; }
.where b { display: block; color: var(--hf-carrot-text, var(--ion-color-carrot)); }
.prayer { font-size: 0.78rem; }
</style>
