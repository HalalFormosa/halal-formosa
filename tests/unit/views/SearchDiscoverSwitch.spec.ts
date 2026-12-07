import { describe, it, expect, vi } from 'vitest'
import { ref, computed, nextTick } from 'vue'

const log = vi.fn()
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: (...a: unknown[]) => log(...a) } }))
import { useSearchMode } from '@/composables/useSearchMode'

function setup() {
  const query = ref('')
  const filters = ref(0)
  const active = computed(() => query.value.length > 0 || filters.value > 0)
  return { query, filters, ...useSearchMode(active, query) }
}

describe('useSearchMode', () => {
  it('starts in discover', () => { expect(setup().searchMode.value).toBe('discover') })

  it('typing a query switches to browse and clearing it returns to discover', async () => {
    const m = setup()
    m.query.value = 'wafer'; await nextTick()
    expect(m.searchMode.value).toBe('browse')
    expect(log).toHaveBeenCalledWith('search_mode_switch', { to: 'browse', reason: 'query' })
    m.query.value = ''; await nextTick()
    expect(m.searchMode.value).toBe('discover')
  })

  it('a filter switches to browse with reason filter', async () => {
    const m = setup(); log.mockClear()
    m.filters.value = 1; await nextTick()
    expect(log).toHaveBeenCalledWith('search_mode_switch', { to: 'browse', reason: 'filter' })
  })

  it('after tapping Browse, clearing a query stays in browse', async () => {
    const m = setup()
    m.setSearchMode('browse', 'tap')
    m.query.value = 'x'; await nextTick(); m.query.value = ''; await nextTick()
    expect(m.searchMode.value).toBe('browse')
  })
})
