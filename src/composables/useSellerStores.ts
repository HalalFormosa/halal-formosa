import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { getManagedStores } from '@/services/MarketplaceService'

/** The stores the signed-in user runs (own first), and which one a seller page is showing (?store=). */
export function useSellerStores() {
  const route = useRoute()
  const stores = ref<any[]>([])
  const storeId = ref<string | null>(null)
  const store = computed(() => stores.value.find(s => s.id === storeId.value) ?? null)

  async function loadStores() {
    stores.value = await getManagedStores()
    const wanted = stores.value.find(s => s.id === route.query.store)
    storeId.value = (wanted ?? stores.value[0])?.id ?? null
  }

  return { stores, storeId, store, loadStores }
}
