<template>
  <!-- Our own invitation to Pro. It takes a turn in the sponsor spots, so lists carry no extra cards.
       It has no "Remove ads" link: the card itself opens the paywall. -->
  <button v-if="!isDonor" type="button" :class="['pro-invite', 'pro-invite--' + variant]" @click.stop="openPaywall">
    <img class="pro-invite-mark" :src="MARK" alt="" />
    <span class="pro-invite-text">
      <strong>{{ $t('profile.pro.title') }}</strong>
      <span>{{ benefits }}</span>
    </span>
    <span class="pro-invite-cta">{{ $t('profile.pro.upgrade') }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { isDonor, hasPaidPlan } from '@/composables/useSubscriptionStatus'
import { openRemoveAds } from '@/utils/removeAds'

const props = withDefaults(defineProps<{
  /** row: in a list; tile: one cell or a full row of a grid; reel: a full-height post. */
  variant?: 'row' | 'tile' | 'reel'
  source: string
}>(), { variant: 'row' })

const { t } = useI18n()
const MARK = '/android-chrome-192x192.png'
// A paid plan already has no ads, so Pro isn't sold to it on that.
const benefits = computed(() => ['noAds', 'unlimitedScans', 'aiExplanation'].filter(k => k !== 'noAds' || !hasPaidPlan.value).map(k => t('profile.pro.benefits.' + k)).join(' · '))

function openPaywall() {
  void openRemoveAds(props.source, t('profile.pro.nativeOnly'))
}
</script>

<style scoped>
.pro-invite { display: flex; align-items: center; gap: 12px; width: 100%; box-sizing: border-box; padding: 14px; border: 1px solid rgba(var(--ion-color-carrot-rgb), 0.6); border-radius: var(--radius-lg); background: linear-gradient(135deg, rgba(var(--ion-color-carrot-rgb), 0.22), rgba(var(--ion-color-carrot-rgb), 0.06)), var(--card-bg); color: var(--ion-color-dark); font: inherit; text-align: left; cursor: pointer; }
.pro-invite-mark { width: 44px; height: 44px; flex-shrink: 0; border-radius: 10px; }
.pro-invite-text { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 2px; }
.pro-invite-text strong { font-size: 15px; font-weight: 800; }
.pro-invite-text span { font-size: 12px; line-height: 1.35; color: var(--hf-muted-text); }
.pro-invite-cta { flex-shrink: 0; padding: 8px 12px; border-radius: 999px; background: var(--ion-color-carrot); color: #000; font-size: 12px; font-weight: 800; }

/* In a list the button gets its own line, so the text is not squeezed on a phone. */
.pro-invite--row { flex-wrap: wrap; }
.pro-invite--row .pro-invite-cta { flex-basis: 100%; text-align: center; }

/* A narrow cell or the map strip: everything stacks and stays centred. */
.pro-invite--tile { flex-direction: column; justify-content: center; text-align: center; height: 100%; }
.pro-invite--tile .pro-invite-text { flex: 0 0 auto; }

.pro-invite--reel { flex-direction: column; justify-content: center; gap: 18px; height: 100%; padding: 32px; border-radius: 20px; text-align: center; background: linear-gradient(160deg, #e67e22, #7a3d0c 55%, #111); color: #fff; }
.pro-invite--reel .pro-invite-mark { width: 88px; height: 88px; border-radius: 20px; }
.pro-invite--reel .pro-invite-text { flex: 0 0 auto; gap: 8px; }
.pro-invite--reel .pro-invite-text strong { font-size: 24px; }
.pro-invite--reel .pro-invite-text span { font-size: 15px; color: rgba(255, 255, 255, 0.85); }
.pro-invite--reel .pro-invite-cta { padding: 14px 28px; font-size: 15px; }
</style>
