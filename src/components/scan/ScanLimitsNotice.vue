<template>
  <p v-if="!isDonor" class="scan-limits-notice" data-testid="scan-limits-notice">
    {{ t('guestScan.notice', {
      guest: t('guestScan.perDay', guestPerDay),
      free: t('guestScan.perDay', freePerDay),
    }) }}
  </p>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { isDonor } from '@/composables/useSubscriptionStatus'

/**
 * One muted line so nobody is surprised by a scan limit:
 * "Not signed in: 1 scan a day. Signed in: 5 scans a day. Pro: unlimited."
 * guestPerDay comes from the server setting that enforces it (guest_scan_status().per_day),
 * freePerDay from DAILY_SCAN_LIMIT. Pro users have no limit to explain, so it is hidden for them.
 * "guestScan.perDay" carries the plural forms ("{n} scan a day | {n} scans a day").
 */
defineProps<{ guestPerDay: number; freePerDay: number }>()

const { t } = useI18n()
</script>

<style scoped>
.scan-limits-notice {
  margin: 12px 0 0;
  font-size: 12px;
  line-height: 1.4;
  text-align: center;
  color: var(--ion-color-medium, #92949c);
}
</style>
