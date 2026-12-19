<template>
  <button
    type="button"
    class="love-btn"
    :class="[size, { loved: state.loved, pop: popping, stack }]"
    :aria-pressed="state.loved"
    :aria-label="state.loved ? t('discover.love.remove') : t('discover.love.add')"
    @click.stop="onTap"
  >
    <ion-icon :icon="state.loved ? heart : heartOutline" class="love-icon" aria-hidden="true" />
    <span v-if="state.count >= 1" class="love-count">{{ state.count }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { IonIcon } from '@ionic/vue'
import { heart, heartOutline } from 'ionicons/icons'
import { useI18n } from 'vue-i18n'
import { useLoves } from '@/composables/useLoves'
import type { LoveSource } from '@/types/Discover'

/** The heart: carrot orange (never red, red means Haram), public count from 1 up, 200 ms pop when loved. */
const props = withDefaults(defineProps<{ productId: string; source: LoveSource; size?: 'md' | 'sm'; stack?: boolean }>(), { size: 'md', stack: false })
const { t } = useI18n()
const loves = useLoves()
const state = computed(() => loves.stateOf(props.productId))
const popping = ref(false)

watch(() => state.value.loved, () => {
  popping.value = true
  setTimeout(() => { popping.value = false }, 220)
})

function onTap() {
  loves.toggle(props.productId, props.source)
}
</script>

<style scoped>
.love-btn {
  display: inline-flex; align-items: center; gap: 6px; min-width: 44px; min-height: 44px; padding: 0 8px;
  border: 0; background: none; color: var(--ion-text-color); font: inherit; font-size: 14px; font-weight: 700; cursor: pointer;
}
.love-btn.stack { flex-direction: column; gap: 2px; padding: 0; font-size: 12px; }
.love-btn.stack .love-icon { font-size: 32px; }
.love-btn.sm { min-width: 32px; min-height: 32px; padding: 0 6px; font-size: 12px; }
.love-icon { font-size: 26px; }
.sm .love-icon { font-size: 18px; }
.love-btn.loved .love-icon { color: var(--ion-color-carrot); }
.love-btn.pop .love-icon { animation: love-pop 200ms ease-out; }
@keyframes love-pop { 0% { transform: scale(1); } 40% { transform: scale(1.25); } 100% { transform: scale(1); } }
@media (prefers-reduced-motion: reduce) { .love-btn.pop .love-icon { animation: none; } }
</style>
