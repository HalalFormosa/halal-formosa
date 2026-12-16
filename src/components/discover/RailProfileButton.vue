<template>
  <button type="button" class="rail-profile" :class="{ plain }" :aria-label="t('profile.title')" @click.stop="goProfile">
    <img v-if="pic && !failed" :src="pic" alt="" class="rail-profile-img" @error="failed = true" />
    <ion-icon v-else :icon="personCircle" class="rail-profile-ph" aria-hidden="true" />
    <span v-if="!plain && unread > 0" class="rail-profile-dot" aria-hidden="true"></span>
  </button>
</template>

<script lang="ts">
import { ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import { isMemberSession } from '@/utils/guestAwareness'

// One shared copy for every card on screen.
const pic = ref<string | null>(null)
let started = false
function applySession(session: any) {
  pic.value = isMemberSession(session) ? session?.user?.user_metadata?.avatar_url || null : null
}
function start() {
  if (started) return
  started = true
  void supabase.auth.getSession().then(({ data }) => applySession(data.session))
  supabase.auth.onAuthStateChange((_e, session) => applySession(session))
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { IonIcon } from '@ionic/vue'
import { personCircle } from 'ionicons/icons'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useNotifications } from '@/composables/useNotifications'

defineProps<{ plain?: boolean }>()
const { t } = useI18n()
const router = useRouter()
const { totalUnreadCount } = useNotifications()
const unread = computed(() => totalUnreadCount.value)
const failed = ref(false)
start()

function goProfile() {
  router.push('/profile')
}
</script>

<style scoped>
.rail-profile { position: relative; width: 48px; height: 48px; padding: 0; border: 2px solid #fff; border-radius: 50%; background: rgba(0, 0, 0, 0.35); overflow: visible; cursor: pointer; display: flex; align-items: center; justify-content: center; margin-bottom: 4px; box-shadow: 0 1px 6px rgba(0, 0, 0, 0.5); }
.rail-profile.plain { width: 34px; height: 34px; margin: 0; border-width: 1.5px; border-color: var(--imm-fg, #fff); box-shadow: none; }
.rail-profile.plain .rail-profile-ph { font-size: 30px; color: var(--imm-fg, #fff); }
.rail-profile-img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; display: block; }
.rail-profile-ph { font-size: 40px; color: #fff; }
.rail-profile-dot { position: absolute; top: -2px; right: -2px; width: 12px; height: 12px; border-radius: 50%; background: var(--ion-color-carrot); border: 2px solid #111; }
</style>
