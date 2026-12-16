<template>
  <button type="button" class="head-bell" :aria-label="t('notifications.title')" @click.stop="router.push('/notifications')">
    <ion-icon :icon="notificationsOutline" aria-hidden="true" />
    <span v-if="count > 0" class="head-bell-badge">{{ count > 9 ? '9+' : count }}</span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { IonIcon } from '@ionic/vue'
import { notificationsOutline } from 'ionicons/icons'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useNotifications } from '@/composables/useNotifications'
import { useDailyMissions } from '@/composables/useDailyMissions'

const { t } = useI18n()
const router = useRouter()
const { totalUnreadCount } = useNotifications()
const { allCompleted, claimedBonus } = useDailyMissions()
// Same count the old title bar showed: unread notifications plus a nudge while today's missions are still open.
const count = computed(() => totalUnreadCount.value + (!allCompleted.value || !claimedBonus.value ? 1 : 0))
</script>

<style scoped>
.head-bell { position: relative; width: 40px; height: 40px; padding: 0; border: 0; background: transparent; color: var(--imm-fg, #fff); display: flex; align-items: center; justify-content: center; cursor: pointer; }
.head-bell ion-icon { font-size: 26px; }
.head-bell-badge { position: absolute; top: 2px; right: 0; min-width: 17px; height: 17px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: var(--ion-color-danger, #e5484d); color: #fff; font-size: 10px; font-weight: 700; line-height: 17px; text-align: center; }
</style>
