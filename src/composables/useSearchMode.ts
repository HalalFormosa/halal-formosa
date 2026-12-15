import { ref, watch, type Ref } from 'vue'
import { ActivityLogService } from '@/services/ActivityLogService'

export type SearchMode = 'discover' | 'browse'

/**
 * Discover | Browse for the Search tab. Starts in Discover. Typing a query means the person is looking for
 * something, so it flips to Browse; clearing it returns to Discover, unless they tapped Browse themselves.
 * (Filters and sort stay in Discover: the feed applies them itself.)
 */
export function useSearchMode(hasActiveFilters: Ref<boolean>, searchQuery: Ref<string>) {
  const searchMode = ref<SearchMode>('discover')
  let userPickedBrowse = false

  function setSearchMode(to: SearchMode, reason: 'tap' | 'query' | 'filter') {
    if (searchMode.value === to) return
    searchMode.value = to
    if (reason === 'tap') userPickedBrowse = to === 'browse'
    ActivityLogService.log('search_mode_switch', { to, reason })
  }

  watch(hasActiveFilters, (active) => {
    if (active) setSearchMode('browse', searchQuery.value.length > 0 ? 'query' : 'filter')
    else if (!userPickedBrowse) setSearchMode('discover', 'query')
  })

  return { searchMode, setSearchMode }
}
