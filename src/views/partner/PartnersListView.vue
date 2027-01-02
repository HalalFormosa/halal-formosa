<template>
  <ion-page>
    <ion-header>
      <app-header
          :title="$t('partner.title')"
          :showBack="true"
          backRoute="/home"
          icon="none"
      />

      <!-- Search bar -->
      <ion-toolbar style="padding: 8px;">
        <ion-searchbar
            v-model="searchQuery"
            :placeholder="$t('partner.searchPlaceholder')"
            :debounce="500"
            class="rounded"
            @ionInput="handleSearchInput"
        />
      </ion-toolbar>

      <!-- Filter toggle -->
      <ion-toolbar class="search-toolbar">
        <ion-button fill="clear" size="small" @click="showFilters = !showFilters">
          <ion-icon :icon="funnelOutline" />
          <ion-text class="toolbar-label">
            &nbsp; {{ $t('common.filters') }}
          </ion-text>
          <ion-icon :icon="showFilters ? chevronUpOutline : chevronDownOutline" />
        </ion-button>

        <transition name="collapse">
          <div v-show="showFilters" class="filter-section">
            <!-- Categories -->
            <div class="filter-title">
              <ion-icon :icon="pricetagsOutline" />
              {{ $t('partner.categories') }}
            </div>

            <div class="category-bar">
              <ion-chip
                  v-for="cat in categories"
                  :key="cat.id"
                  class="category-chip"
                  :class="{ active: activeCategoryIds.includes(cat.id) }"
                  @click="toggleCategory(cat.id)"
              >
                <ion-label>
                  {{ cat.name }}
                </ion-label>
              </ion-chip>

            </div>
          </div>
        </transition>
      </ion-toolbar>
    </ion-header>



    <ion-content class="ion-padding">

      <div class="list-section-header">
        <ion-button
            v-if="activeCategoryIds.length"
            size="small"
            fill="clear"
            color="medium"
            class="clear-filters-btn"
            @click="clearFilters"
        >
          {{ $t('partner.actions.clearFilters') }}
        </ion-button>
      </div>

      <!-- List -->
      <div class="discover-grid">

        <!-- Skeleton -->
        <template v-if="loading">
          <ion-card
              v-for="n in 4"
              :key="'skeleton-' + n"
              class="discover-item"
          >
            <ion-skeleton-text
                animated
                style="width:100%;height:140px;border-radius:12px;"
            />
            <ion-skeleton-text
                animated
                style="width:80%;height:16px;margin:8px auto;"
            />
          </ion-card>
        </template>

        <!-- Data -->
        <template v-else>
          <ion-card
              v-for="body in filteredBodies"
              :key="body.id"
              :class="['discover-item', body.tier, { 'has-tier': !!body.tier }]"
              button
              @click="openPartner(body)"
          >
            <!-- Logo Container -->
            <div class="logo-wrapper">
              <img
                  :src="body.logo || '/placeholders/image.svg'"
                  :alt="body.name"
                  class="partner-logo"
              />
            </div>

            <!-- Info Container -->
            <div class="partner-info">
              <div class="scope-chips">
                <span
                    v-for="s in body.scopes.slice(0, 2)"
                    :key="s.id"
                    class="scope-tag"
                >
                  {{ s.name }}
                </span>
                <span v-if="body.scopes.length > 2" class="scope-tag more">
                  +{{ body.scopes.length - 2 }}
                </span>
              </div>

              <h3 class="partner-name">
                {{ body.name }}
              </h3>
              
              <div v-if="body.tier" :class="['premium-badge', body.tier]">
                <ion-icon :icon="checkmarkCircle" v-if="body.tier === 'gold'" />
                <span>{{ $t('home.partnerTier', { tier: body.tier.toUpperCase() }) }}</span>
              </div>
            </div>
          </ion-card>
        </template>

      </div>


      <p
          v-if="!loading && filteredBodies.length === 0"
          class="text-center text-sm text-gray-500 mt-8"
      >
        {{ $t('partner.noPartnerFound') }}
      </p>


    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import {
  IonPage,
  IonContent,
  IonSearchbar,
  IonChip,
  IonCard,
  IonLabel,
  IonSkeletonText,
  IonIcon,
    IonHeader,
    IonButton,
    IonToolbar,
    IonText,
    IonBadge
} from '@ionic/vue'
import { useRouter } from 'vue-router'
import AppHeader from '@/components/AppHeader.vue'
import {
  chevronDownOutline,
  chevronUpOutline,
  funnelOutline,
  pricetagsOutline,
  checkmarkCircle,
  closeCircleOutline
} from "ionicons/icons";
import {ActivityLogService} from "@/services/ActivityLogService";

/* ---------------- State ---------------- */
const router = useRouter()
const loading = ref(true)
const activeCategoryIds = ref<string[]>([])

import { supabase } from '@/plugins/supabaseClient'
const searchQuery = ref('')
const showFilters = ref(false)

const TIER_PRIORITY: Record<string, number> = {
  gold: 3,
  silver: 2,
  bronze: 1
}

/* ---------------- Scopes ---------------- */
type PartnerCategory = {
  id: string
  name: string
  slug: string
  icon?: string | null
  color?: string | null
}


const categories = ref<PartnerCategory[]>([])


async function fetchCategories() {
  const { data, error } = await supabase
      .from('partner_scopes')
      .select('id, name, slug, icon, color')
      .eq('is_active', true)
      .order('name')

  if (error) {
    console.error('[Scopes]', error)
    return
  }

  categories.value = data ?? []
}

async function fetchPartners() {
  const { data, error } = await supabase
      .from('partners')
      .select(`
      id,
      name,
      logo_url,
      partner_tier,
      partners_scopes (
        scope_id,
        partner_scopes (
          id,
          name,
          color
        )
      )
    `)
      .eq('is_active', true)

  if (error) {
    console.error('[Partners]', error)
    return
  }

  bodies.value = (data ?? []).map((b: any) => ({
    id: b.id as string,
    name: b.name as string,
    logo: b.logo_url as string | null,
    tier: b.partner_tier as 'gold' | 'silver' | 'bronze' | null,
    scopeIds: (b.partners_scopes ?? []).map(
        (s: any) => s.scope_id as string
    ),
    scopes: (b.partners_scopes ?? []).map((s: any) => ({
      id: s.partner_scopes.id as string,
      name: s.partner_scopes.name as string,
      color: s.partner_scopes.color as string | null
    }))
  }))
}

/* ---------------- Placeholder Data ---------------- */
const bodies = ref<any[]>([])


/* ---------------- Computed ---------------- */
const filteredBodies = computed(() => {
  return bodies.value
      .filter(body => {
        const matchesSearch =
            body.name.toLowerCase().includes(searchQuery.value.toLowerCase())

        if (!activeCategoryIds.value.length) {
          return matchesSearch
        }

        const matchesCategory = body.scopeIds.some((id: string) =>
            activeCategoryIds.value.includes(id)
        )

        return matchesSearch && matchesCategory
      })
      .sort((a, b) => {
        const tierA = TIER_PRIORITY[a.tier ?? ''] ?? 0
        const tierB = TIER_PRIORITY[b.tier ?? ''] ?? 0

        // 🔥 Tier first
        if (tierA !== tierB) {
          return tierB - tierA
        }

        // 🔤 Then name
        return a.name.localeCompare(b.name)
      })
})




/* ---------------- Helpers ---------------- */
/* ---------------- Methods ---------------- */
function handleSearchInput(ev: Event) {
  const q = (ev.target as HTMLInputElement).value.trim()
  searchQuery.value = q

  if (q.length > 1) {
    ActivityLogService.log('partner_search', { query: q })
  }
}


function toggleCategory(id: string) {
  const idx = activeCategoryIds.value.indexOf(id)

  if (idx === -1) {
    activeCategoryIds.value.push(id)
    ActivityLogService.log('partner_filter_add', { category_id: id })
  } else {
    activeCategoryIds.value.splice(idx, 1)
    ActivityLogService.log('partner_filter_remove', { category_id: id })
  }
}





function openPartner(partner: any) {
  ActivityLogService.log('partner_click', {
    source: 'partners_page',
    partner_id: partner.id,
    partner_name: partner.name,
    partner_tier: partner.tier,
    active_categories: activeCategoryIds.value,
    search_query: searchQuery.value || null
  })

  router.push(`/partner/${partner.id}`)
}

function clearFilters() {
  ActivityLogService.log('partner_filter_clear', {
    cleared_categories: activeCategoryIds.value
  })

  activeCategoryIds.value = []
}

/* ---------------- Lifecycle ---------------- */
onMounted(async () => {
  ActivityLogService.log('partners_page_open')

  loading.value = true
  await Promise.all([
    fetchCategories(),
    fetchPartners()
  ])
  loading.value = false
})


</script>

<style scoped>
/* Cards use the app's own tokens, so they follow the theme picked in the app,
   not the phone's dark setting. */
.discover-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 8px 0;
}

.discover-item {
  position: relative;
  display: flex;
  flex-direction: column;
  margin: 0;
  overflow: hidden;
  border-radius: var(--radius-lg);
  border: 1px solid var(--card-border);
  box-shadow: var(--card-shadow);
  background: var(--card-bg);
  transition: transform 0.2s ease;
}

.discover-item:active { transform: scale(0.97); }

.discover-item.gold { grid-column: span 2; background: var(--tier-gold-bg); border-color: rgba(202, 138, 4, 0.4); }
.discover-item.silver { background: var(--tier-silver-bg); }
.discover-item.bronze { background: var(--tier-bronze-bg); }

@media (min-width: 768px) {
  .discover-grid { grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
  .discover-item.gold { grid-column: span 1; }
}

/* Logos are drawn for white, so this area stays white in both themes. */
.logo-wrapper {
  width: 100%;
  height: 104px;
  padding: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #ffffff;
  border-bottom: 1px solid var(--card-border);
}

.partner-logo {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.partner-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px;
  text-align: center;
}

.partner-name {
  order: -1;
  margin: 0;
  font-size: var(--hf-text-heading);
  font-weight: var(--hf-weight-bold);
  color: var(--ion-color-dark);
  line-height: 1.3;
}

/* =========================
   Badges & Labels
   ========================= */

.premium-badge {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: auto;
  padding: 4px 8px;
  border-radius: 999px;
  font-size: var(--hf-text-caption);
  font-weight: var(--hf-weight-bold);
}

.premium-badge.gold { background: #facc15; color: #422006; }
.premium-badge.silver { background: #e5e7eb; color: #1f2937; }
.premium-badge.bronze { background: #f59e0b; color: #000000; }

/* =========================
   Scope Chips (Custom Tags)
   ========================= */

.scope-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

/* Neutral on purpose: green is kept for the Halal verdict. */
.scope-tag {
  background: rgba(128, 128, 128, 0.14);
  color: var(--ion-text-color);
  padding: 4px 8px;
  border-radius: 999px;
  font-size: var(--hf-text-caption);
  line-height: 1.35;
}

/* =========================
   Filters & categories
   ========================= */

.category-bar {
  display: flex;
  gap: 10px;
  overflow-x: auto;
  padding: 12px 16px;
  scrollbar-width: none;
}

.category-bar::-webkit-scrollbar { display: none; }

.category-chip {
  border: 1px solid var(--card-border);
  background: var(--card-bg);
  color: var(--hf-muted-text);
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
}

.category-chip.active {
  background: var(--ion-color-carrot);
  color: #000000;
  border-color: var(--ion-color-carrot);
}

/* =========================
   Search Extras
   ========================= */

ion-searchbar.rounded {
  --border-radius: var(--radius-lg);
  --box-shadow: none;
  --background: var(--card-inner-bg);
  padding: 0;
}

.filter-section {
  padding: 8px 16px 16px;
  background: var(--ion-toolbar-background);
}

.filter-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--ion-color-dark);
  margin-bottom: 6px;
}

.search-toolbar {
  --border-style: none;
}

.search-toolbar ion-button[fill="clear"] {
  --border-radius: 999px;
  border-radius: 999px;
  min-height: 36px;
  text-transform: none;
  letter-spacing: 0;
  font-size: var(--hf-text-body);
  --background: var(--card-bg);
  --color: var(--ion-color-dark);
  border: 1px solid var(--card-border);
  margin: 0 12px;
  font-weight: var(--hf-weight-bold);
}

.text-center { text-align: center; }
.text-sm { font-size: 0.875rem; }
.text-gray-500 { color: var(--ion-color-medium); }
.mt-8 { margin-top: 2rem; }

/* =========================
   Section Header
   ========================= */
.list-section-header {
  display: flex;
  align-items: center;
}

.clear-filters-btn {
  margin: 0 0 0 auto;
  --padding-start: 8px;
  --padding-end: 8px;
  font-size: 0.8rem;
}</style>
