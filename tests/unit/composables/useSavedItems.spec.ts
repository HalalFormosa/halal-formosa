import { describe, it, expect, vi, beforeEach } from 'vitest'
import { supabase } from '@/plugins/supabaseClient'

vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
import { ActivityLogService } from '@/services/ActivityLogService'
import { useSavedItems, resetSavedItemsState } from '@/composables/useSavedItems'

let existing: unknown = null
let insertError: { code?: string; message?: string } | null = null
let counts = 0
const insert = vi.fn(() => Promise.resolve({ error: insertError }))

function chain(table: string) {
  const c: any = {}
  c.select = vi.fn((_cols?: string, opts?: { head?: boolean }) => {
    if (opts?.head) return { eq: () => Promise.resolve({ count: counts }) }
    return c
  })
  c.eq = vi.fn(() => c)
  c.order = vi.fn(() => Promise.resolve({ data: [{ id: 'f1', name: 'Pantry', saved_items: [{ product_id: 'p9' }] }] }))
  c.maybeSingle = vi.fn(() => Promise.resolve({ data: existing }))
  c.insert = table === 'saved_items' ? insert : vi.fn(() => ({ select: () => ({ single: () => Promise.resolve({ data: { id: 'f2', name: 'New' }, error: null }) }) }))
  return c
}
;(supabase as any).from = vi.fn((t: string) => chain(t))

beforeEach(() => {
  resetSavedItemsState(); existing = null; insertError = null; counts = 0; insert.mockClear(); (ActivityLogService.log as any).mockClear()
})

describe('requestSave', () => {
  it('blocks a free user who has hit the limit on an unsaved product', () => {
    const s = useSavedItems(); s.totalSaved.value = 5
    expect(s.requestSave('p1', false)).toBe('limit_reached')
  })
  it('lets a Pro user past the limit', () => {
    const s = useSavedItems(); s.totalSaved.value = 5
    expect(s.requestSave('p1', true)).toBe('open_sheet')
  })
  it('lets a free user add an already saved product to another folder even at the limit', () => {
    const s = useSavedItems(); s.totalSaved.value = 5; s.seedSaved(['p1'])
    expect(s.requestSave('p1', false)).toBe('open_sheet')
  })
})

describe('load', () => {
  it('loads folders, count and saved state', async () => {
    counts = 4; existing = null
    const s = useSavedItems(); await s.load('u1', 'p1')
    expect(s.folders.value).toEqual([{ id: 'f1', name: 'Pantry', count: 1, productIds: ['p9'] }])
    expect(s.totalSaved.value).toBe(4)
  })
})

describe('saveToFolder', () => {
  it('saves, counts and logs with source', async () => {
    const s = useSavedItems()
    expect(await s.saveToFolder('u1', 'p1', 'f1', 'feed', '123')).toBe('saved')
    expect(s.isSaved('p1')).toBe(true)
    expect(s.totalSaved.value).toBe(1)
    expect(ActivityLogService.log).toHaveBeenCalledWith('product_save_success', { barcode: '123', product_id: 'p1', folder_id: 'f1', source: 'feed' })
  })
  it('reports a duplicate (23505) as already_saved and does not count it', async () => {
    insertError = { code: '23505' }
    const s = useSavedItems()
    expect(await s.saveToFolder('u1', 'p1', 'f1', 'details')).toBe('already_saved')
    expect(s.totalSaved.value).toBe(0)
  })
  it('does not insert when the row already exists', async () => {
    existing = { id: 'x' }
    const s = useSavedItems()
    expect(await s.saveToFolder('u1', 'p1', 'f1', 'details')).toBe('already_saved')
    expect(insert).not.toHaveBeenCalled()
  })
  it('returns error and logs on other failures', async () => {
    insertError = { code: '500', message: 'boom' }
    const s = useSavedItems()
    expect(await s.saveToFolder('u1', 'p1', 'f1', 'details', '123')).toBe('error')
    expect(ActivityLogService.log).toHaveBeenCalledWith('product_save_failed', { barcode: '123', product_id: 'p1', folder_id: 'f1', error_message: 'boom' })
  })
})

describe('createFolder', () => {
  it('adds the folder to the front and logs', async () => {
    const s = useSavedItems()
    const f = await s.createFolder('u1', ' New ')
    expect(f).toEqual({ id: 'f2', name: 'New', count: 0, productIds: [] })
    expect(s.folders.value[0]).toEqual({ id: 'f2', name: 'New', count: 0, productIds: [] })
    expect(ActivityLogService.log).toHaveBeenCalledWith('saved_folder_create', { kind: 'product', folder_id: 'f2' })
  })
  it('ignores a blank name', async () => {
    const s = useSavedItems()
    expect(await s.createFolder('u1', '   ')).toBeNull()
  })
})
