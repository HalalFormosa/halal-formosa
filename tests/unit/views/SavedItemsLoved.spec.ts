import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@ionic/vue', () => ({
  IonButton: { template: '<button><slot/></button>' }, IonIcon: { template: '<i/>' }, IonSpinner: { template: '<i/>' },
  IonInfiniteScroll: { template: '<div><slot/></div>' }, IonInfiniteScrollContent: { template: '<i/>' },
  toastController: { create: vi.fn().mockResolvedValue({ present: vi.fn() }) },
}))
const fetchLoved = vi.fn()
const setLove = vi.fn()
vi.mock('@/services/DiscoverService', () => ({ LOVED_PAGE_SIZE: 50, fetchLovedProducts: (...a: unknown[]) => fetchLoved(...a), setProductLove: (...a: unknown[]) => setLove(...a) }))
vi.mock('@/composables/useLoves', () => ({ useLoves: () => ({ seed: vi.fn() }) }))

import LovedGrid from '@/components/discover/LovedGrid.vue'

const item = (id: string) => ({ id, barcode: 'b' + id, name: 'Name ' + id, status: 'Halal', photoFrontUrl: null, loveCount: 3, lovedAt: '2026-12-01' })
beforeEach(() => { fetchLoved.mockReset(); setLove.mockReset() })

describe('LovedGrid', () => {
  it('shows loved products in the order the server returned them', async () => {
    fetchLoved.mockResolvedValue([item('a'), item('b')])
    const w = mount(LovedGrid); await flushPromises()
    expect(w.findAll('.name').map((n) => n.text())).toEqual(['Name a', 'Name b'])
    expect(w.emitted('loaded')![0]).toEqual([2])
  })

  it('removes the card after the unlove succeeds', async () => {
    fetchLoved.mockResolvedValue([item('a'), item('b')]); setLove.mockResolvedValue(0)
    const w = mount(LovedGrid); await flushPromises()
    await w.find('.unlove').trigger('click'); await flushPromises()
    expect(setLove).toHaveBeenCalledWith('a', false, 'details')
    expect(w.findAll('.tile')).toHaveLength(1)
  })

  it('keeps the card when the unlove fails', async () => {
    fetchLoved.mockResolvedValue([item('a')]); setLove.mockRejectedValue(new Error('x'))
    const w = mount(LovedGrid); await flushPromises()
    await w.find('.unlove').trigger('click'); await flushPromises()
    expect(w.findAll('.tile')).toHaveLength(1)
  })

  it('zero loves reports 0 so the page falls back to Folders', async () => {
    fetchLoved.mockResolvedValue([])
    const w = mount(LovedGrid); await flushPromises()
    expect(w.emitted('loaded')![0]).toEqual([0])
    expect(w.text()).toContain('discover.loved.empty')
  })
})
