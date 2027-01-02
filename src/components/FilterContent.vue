<script setup lang="ts">
import {
  IonIcon, IonSkeletonText, IonChip, IonLabel
} from '@ionic/vue'
import { ref, onMounted, onUnmounted, nextTick, watch, computed } from 'vue'
import {
  storefrontOutline, pricetagsOutline, shieldCheckmarkOutline,
  swapVerticalOutline, timeOutline, trendingUpOutline, flameOutline, sparklesOutline,
  lockClosedOutline, cubeOutline
} from 'ionicons/icons'
import StoreLogoBar from "@/components/StoreLogoBar.vue";

interface Store {
  id: string
  name: string
  logo_url?: string | null
}

interface Category {
  id: number
  name: string
}

type SortOption = 'recent' | 'views' | 'trending' | 'for_you'

const props = withDefaults(defineProps<{
  loadingStores?: boolean
  stores?: Store[]
  activeStores?: Store[]
  loadingCategories?: boolean
  categories?: Category[]
  activeCategories?: Category[]
  statuses?: { key: string; icon: string }[]
  activeStatuses?: string[]
  hasActiveFilters?: boolean
  categoryIcons?: Record<string, string>
  sortBy?: SortOption
  canShowForYouSort?: boolean
  isDonor?: boolean
}>(), {
  loadingStores: false,
  stores: () => [],
  activeStores: () => [],
  loadingCategories: false,
  categories: () => [],
  activeCategories: () => [],
  statuses: () => [],
  activeStatuses: () => [],
  hasActiveFilters: false,
  categoryIcons: () => ({}),
  sortBy: 'recent',
  canShowForYouSort: false,
  isDonor: false
})

const emit = defineEmits<{
  (e: 'update:activeStores', value: Store[]): void
  (e: 'toggleCategory', cat: Category): void
  (e: 'toggleStatus', status: string): void
  (e: 'clearAllFilters'): void
  (e: 'update:sortBy', value: SortOption): void
}>()

const sortOptions: { key: SortOption; icon: string; labelKey: string }[] = [
  { key: 'for_you', icon: sparklesOutline, labelKey: 'search.sortForYou' },
  { key: 'recent', icon: timeOutline, labelKey: 'search.sortRecent' },
  { key: 'trending', icon: trendingUpOutline, labelKey: 'search.sortTrending' },
  { key: 'views', icon: flameOutline, labelKey: 'search.sortViews' },
]

function toggleCategory(cat: Category) {
  emit('toggleCategory', cat)
}

function toggleStatus(status: string) {
  emit('toggleStatus', status)
}

function clearAllFilters() {
  emit('clearAllFilters')
}

// Local wrapper for modelValue to stay consistent with v-model
const localActiveStores = computed({
  get: () => props.activeStores || [],
  set: (val: Store[]) => emit('update:activeStores', val)
})

</script>

<template>
  <div class="filter-modal-inner">
    <!-- Sort -->
    <div class="filter-section">
      <h3 class="filter-section-title">
        <ion-icon :icon="swapVerticalOutline"/>
        {{ $t('search.filters.sort') || $t('ui.filters.sort') }}
      </h3>
      <div class="category-bar">
        <template v-for="opt in sortOptions" :key="opt.key">
          <ion-chip
              class="modern-category-chip"
              :class="{ active: sortBy === opt.key, 'is-locked': opt.key === 'for_you' && !isDonor }"
              :style="{
                        '--cat-color': 'var(--ion-color-carrot)',
                        '--cat-contrast': 'var(--ion-color-carrot-contrast)',
                        '--cat-bg': sortBy === opt.key ? 'var(--ion-color-carrot)' : 'transparent'
                      }"
              @click="emit('update:sortBy', opt.key)"
          >
            <ion-icon :icon="opt.icon" class="category-icon" />
            <ion-label>{{ $t(opt.labelKey) }}</ion-label>
            <ion-icon v-if="opt.key === 'for_you' && !isDonor" :icon="lockClosedOutline" class="lock-icon" />
          </ion-chip>
        </template>
      </div>
    </div>

    <!-- Stores -->
    <div class="filter-section">
      <h3 class="filter-section-title">
        <ion-icon :icon="storefrontOutline"/>
        {{ $t('search.filters.stores') }}
      </h3>
      <div class="store-scroll">
        <template v-if="loadingStores">
          <ion-skeleton-text
              v-for="n in 10"
              :key="'store-skeleton-' + n"
              animated
              class="skeleton-store"
          />
        </template>
        <template v-else>
          <StoreLogoBar
              :stores="stores"
              mode="filter"
              v-model:activeStores="localActiveStores"
          />
        </template>
      </div>
    </div>

    <!-- Categories -->
    <div class="filter-section">
      <h3 class="filter-section-title">
        <ion-icon :icon="pricetagsOutline"/>
        {{ $t('search.filters.categories') }}
      </h3>
      <div class="category-bar">
        <template v-if="loadingCategories">
          <ion-skeleton-text
              v-for="n in 4"
              :key="'cat-skeleton-' + n"
              animated
              style="width: 100px; height: 28px; border-radius: 100px; margin-right: 8px;"
          />
        </template>
        <template v-else>
          <ion-chip
              v-for="cat in categories"
              :key="cat.id"
              class="modern-category-chip category-chip"
              :class="{ active: activeCategories.some(c => c.id === cat.id) }"
              :style="{ 
                        '--cat-color': 'var(--ion-color-carrot)',
                        '--cat-contrast': 'var(--ion-color-carrot-contrast)',
                        '--cat-bg': activeCategories.some(c => c.id === cat.id) ? 'var(--ion-color-carrot)' : 'transparent'
                      }"
              @click="toggleCategory(cat)"
          >
            <ion-icon class="category-icon" :icon="categoryIcons[cat.name] || cubeOutline"/>
            <ion-label>{{ $te('search.categoriesList.' + cat.name) ? $t('search.categoriesList.' + cat.name) : cat.name }}</ion-label>
          </ion-chip>
        </template>
      </div>
    </div>

    <!-- Status Filter -->
    <div class="filter-section">
      <h3 class="filter-section-title">
        <ion-icon :icon="shieldCheckmarkOutline"/>
        {{ $t('search.filters.statuses') }}
      </h3>
      <div class="category-bar">
        <ion-chip
            v-for="status in statuses"
            :key="status.key"
            class="modern-category-chip status-chip"
            :class="[status.key.toLowerCase(), { active: activeStatuses.includes(status.key) }]"
            @click="toggleStatus(status.key)"
        >
          <ion-icon class="category-icon" :icon="status.icon"/>
          <ion-label>
            {{ $t(`search.status.${status.key}`) }}
          </ion-label>
        </ion-chip>
      </div>
    </div>
  </div>
</template>

<style scoped>
.filter-modal-inner {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.filter-section {
  margin-bottom: 16px;
}

.filter-section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.92rem;
  font-weight: 700;
  color: var(--ion-text-color);
  padding: 0 16px;
  margin-bottom: 12px;
}

.filter-section-title ion-icon {
  font-size: 16px;
  color: var(--ion-color-carrot);
}

.category-bar {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding: 0 16px 8px;
  scrollbar-width: none;
}

.category-bar::-webkit-scrollbar {
  display: none;
}

ion-chip.modern-category-chip {
  --cat-color: var(--ion-color-dark);
  --cat-bg: var(--ion-background-color);
  background: var(--cat-bg) !important;
  color: var(--cat-color);
  height: 44px;
  border-radius: 100px !important;
  --border-radius: 100px !important;
  padding: 0 16px;
  border: 1px solid rgba(var(--ion-color-dark-rgb), 0.12);
  font-weight: 700;
  font-size: 0.82rem;
  transition: all 0.2s ease;
  margin: 0;
  flex-shrink: 0;
  box-shadow: var(--card-shadow);
}

.modern-category-chip.active {
  background: var(--cat-color) !important;
  color: var(--cat-contrast, #ffffff) !important;
  border-color: var(--cat-color) !important;
  box-shadow: var(--card-shadow-hover);
  transform: translateY(-1px);
}

/* color: inherit beats Ionic's grey chip icons, so the icon matches its label. */
.modern-category-chip .category-icon { margin: 0 6px 0 0; font-size: 20px; color: inherit; }

/* Categories read in the normal text colour; only verdicts carry colour. */
ion-chip.category-chip:not(.active) { color: var(--ion-text-color); }

ion-chip.status-chip.halal { --cat-color: var(--hf-success-fill); --cat-contrast: #fff; }
ion-chip.status-chip.muslim-friendly { --cat-color: var(--hf-primary-fill); --cat-contrast: #fff; }
ion-chip.status-chip.syubhah { --cat-color: var(--ion-color-warning); --cat-contrast: var(--ion-color-warning-contrast); }
ion-chip.status-chip.haram { --cat-color: var(--hf-danger-fill); --cat-contrast: #fff; }
ion-chip.status-chip.halal:not(.active) { color: var(--hf-success-text); }
ion-chip.status-chip.muslim-friendly:not(.active) { color: var(--hf-primary-text); }
ion-chip.status-chip.syubhah:not(.active) { color: var(--hf-warning-text); }
ion-chip.status-chip.haram:not(.active) { color: var(--hf-danger-text); }

/* "For You" is a pro/donor-gated sort — kept visible (not hidden) so people
   can see the feature exists, with a lock badge instead of disappearing.
   Tapping it while locked still works: it routes into the app's existing
   upsell/gate screen rather than doing nothing. */
.modern-category-chip.is-locked {
  opacity: 0.75;
}

.modern-category-chip .lock-icon {
  margin-left: 6px;
  margin-right: 0;
  font-size: 0.85rem;
  opacity: 0.7;
}

.store-scroll {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding: 6px 16px;
  flex-wrap: nowrap;
  width: 100%;
}

.skeleton-store {
  width: 60px;
  height: 60px;
  border-radius: 50%;
  flex-shrink: 0;
}
</style>
