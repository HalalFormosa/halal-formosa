import { ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import { ActivityLogService } from '@/services/ActivityLogService'
import { FREE_SAVE_LIMIT } from '@/constants/savedLimits'

/** A folder with how many products it holds and which ones (to tick the folders a product is already in). */
export interface SavedFolder { id: string; name: string; count: number; productIds: string[] }
export type SaveSource = 'feed' | 'details'

// Module-level so the product details page and the Discover feed agree on what is saved.
const folders = ref<SavedFolder[]>([])
const totalSaved = ref(0)
const savedIds = ref<Set<string>>(new Set())

export function resetSavedItemsState() {
  folders.value = []
  totalSaved.value = 0
  savedIds.value = new Set()
}

export function useSavedItems() {
  function isSaved(productId: string): boolean {
    return savedIds.value.has(productId)
  }

  /** Mark products the server already says the viewer saved (from the feed rows). */
  function seedSaved(productIds: string[]) {
    const next = new Set(savedIds.value)
    productIds.forEach((id) => next.add(id))
    savedIds.value = next
  }

  /** Folders, the saved-items count, and whether this product is saved: independent, so all at once. */
  async function load(userId: string, productId: string) {
    const [{ data: folderData }, { data: savedData }, { count }] = await Promise.all([
      supabase.from('saved_item_folders').select('id, name, saved_items(product_id)').eq('user_id', userId).order('created_at', { ascending: false }),
      supabase.from('saved_items').select('id').eq('user_id', userId).eq('product_id', productId),
      supabase.from('saved_items').select('*', { count: 'exact', head: true }).eq('user_id', userId),
    ])
    if (folderData) {
      folders.value = folderData.map((f: { id: string; name: string; saved_items?: { product_id: string }[] | null }) => {
        const productIds = (f.saved_items ?? []).map((i) => i.product_id)
        return { id: f.id, name: f.name, count: productIds.length, productIds }
      })
    }
    if (savedData && savedData.length > 0) seedSaved([productId])
    totalSaved.value = count || 0
  }

  /** Free users can keep FREE_SAVE_LIMIT saves; saving a product they already saved (another folder) is always allowed. */
  function requestSave(productId: string, isDonor: boolean): 'open_sheet' | 'limit_reached' {
    if (!isSaved(productId) && !isDonor && totalSaved.value >= FREE_SAVE_LIMIT) return 'limit_reached'
    return 'open_sheet'
  }

  async function createFolder(userId: string, name: string): Promise<SavedFolder | null> {
    const trimmed = name.trim()
    if (!trimmed) return null
    const { data, error } = await supabase.from('saved_item_folders').insert({ user_id: userId, name: trimmed }).select().single()
    if (!data || error) return null
    ActivityLogService.log('saved_folder_create', { kind: 'product', folder_id: data.id })
    const folder: SavedFolder = { id: data.id, name: data.name, count: 0, productIds: [] }
    folders.value.unshift(folder)
    return folder
  }

  async function saveToFolder(
    userId: string, productId: string, folderId: string, source: SaveSource, barcode?: string,
  ): Promise<'saved' | 'already_saved' | 'error'> {
    // Check first so a duplicate does not show up as a Postgres 23505 network error.
    const { data: existing } = await supabase.from('saved_items').select('id')
      .eq('user_id', userId).eq('folder_id', folderId).eq('product_id', productId).maybeSingle()
    if (existing) {
      seedSaved([productId])
      return 'already_saved'
    }
    const { error } = await supabase.from('saved_items').insert({ user_id: userId, folder_id: folderId, product_id: productId })
    if (!error) {
      seedSaved([productId])
      totalSaved.value += 1
      const f = folders.value.find((x) => x.id === folderId)
      if (f && !f.productIds.includes(productId)) { f.productIds = [...f.productIds, productId]; f.count += 1 }
      ActivityLogService.log('product_save_success', { barcode, product_id: productId, folder_id: folderId, source })
      return 'saved'
    }
    if (error.code === '23505') {
      seedSaved([productId])
      return 'already_saved'
    }
    ActivityLogService.log('product_save_failed', { barcode, product_id: productId, folder_id: folderId, error_message: error.message })
    console.error('Failed to save', error)
    return 'error'
  }

  return { folders, totalSaved, isSaved, seedSaved, load, requestSave, createFolder, saveToFolder }
}
