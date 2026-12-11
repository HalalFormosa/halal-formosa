import { describe, it, expect, vi, beforeEach } from 'vitest'
import { supabase } from '@/plugins/supabaseClient'

const push = vi.fn()
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))
const toastCreate = vi.fn(() => Promise.resolve({ present: vi.fn() }))
vi.mock('@ionic/vue', () => ({ toastController: { create: (o: unknown) => toastCreate(o) } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }))
vi.mock('@capacitor/haptics', () => ({ Haptics: { impact: vi.fn() }, ImpactStyle: { Light: 'LIGHT' } }))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: vi.fn() } }))
vi.mock('@/i18n', () => ({ i18n: { global: { t: (k: string) => k } } }))
vi.mock('@/services/DiscoverService', () => ({ setProductLove: vi.fn() }))

import { setProductLove } from '@/services/DiscoverService'
import { ActivityLogService } from '@/services/ActivityLogService'
import { useLoves, resetLovesState } from '@/composables/useLoves'

const setLove = setProductLove as unknown as ReturnType<typeof vi.fn>
const flush = () => new Promise((r) => setTimeout(r, 0))
function signedIn(anonymous = false) {
  ;(supabase.auth as any).getSession = vi.fn().mockResolvedValue({ data: { session: { user: { id: 'u1', is_anonymous: anonymous } } } })
}
function signedOut() {
  ;(supabase.auth as any).getSession = vi.fn().mockResolvedValue({ data: { session: null } })
}

beforeEach(() => {
  resetLovesState(); setLove.mockReset(); push.mockReset(); toastCreate.mockClear(); (ActivityLogService.log as any).mockClear(); signedIn()
})

describe('toggle', () => {
  it('flips the heart and count before the server answers', async () => {
    let resolve!: (n: number) => void
    setLove.mockImplementation(() => new Promise<number>((r) => { resolve = r }))
    const { seed, toggle, stateOf } = useLoves()
    seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    const p = toggle('p1', 'feed')
    await flush()
    expect(stateOf('p1')).toEqual({ loved: true, count: 5 })
    resolve(5); await p
    expect(stateOf('p1')).toEqual({ loved: true, count: 5 })
    expect(setLove).toHaveBeenCalledWith('p1', true, 'discover_feed')
    expect(ActivityLogService.log).toHaveBeenCalledWith('product_love', { product_id: 'p1', source: 'feed' })
  })

  it('maps details and loved_list to the details surface', async () => {
    setLove.mockResolvedValue(1)
    const { seed, toggle } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 0 }])
    await toggle('p1', 'loved_list')
    expect(setLove).toHaveBeenCalledWith('p1', true, 'details')
  })

  it('reverts and shows a toast when the server fails', async () => {
    setLove.mockRejectedValue(new Error('product_not_found'))
    const { seed, toggle, stateOf } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    await toggle('p1', 'feed')
    expect(stateOf('p1')).toEqual({ loved: false, count: 4 })
    expect(toastCreate).toHaveBeenCalledTimes(1)
  })

  it('serialises rapid taps and lands on the last intent (on, off, on)', async () => {
    const resolvers: Array<(n: number) => void> = []
    setLove.mockImplementation(() => new Promise<number>((r) => { resolvers.push(r) }))
    const { seed, toggle, stateOf } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    const a = toggle('p1', 'feed'); await flush()
    const b = toggle('p1', 'feed'); await flush()
    const c = toggle('p1', 'feed'); await flush()
    expect(stateOf('p1').loved).toBe(true)
    resolvers[0](5)
    await Promise.all([a, b, c])
    expect(setLove.mock.calls.length).toBeLessThanOrEqual(2)
    expect(setLove.mock.calls.at(-1)![1]).toBe(true)
    expect(stateOf('p1')).toEqual({ loved: true, count: 5 })
  })

  it('sends the latest intent when it differs (on then off)', async () => {
    const resolvers: Array<(n: number) => void> = []
    setLove.mockImplementation(() => new Promise<number>((r) => { resolvers.push(r) }))
    const { seed, toggle, stateOf } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    const a = toggle('p1', 'feed'); await flush()
    const b = toggle('p1', 'feed'); await flush()
    resolvers[0](5); await flush()
    resolvers[1](4)
    await Promise.all([a, b])
    expect(setLove.mock.calls.map((c) => c[1])).toEqual([true, false])
    expect(stateOf('p1')).toEqual({ loved: false, count: 4 })
  })

  it('a double-tap (forceLove) on an already loved product does nothing', async () => {
    const { seed, toggle, stateOf } = useLoves(); seed([{ id: 'p1', viewerLoved: true, loveCount: 4 }])
    await toggle('p1', 'feed', { forceLove: true })
    expect(setLove).not.toHaveBeenCalled()
    expect(stateOf('p1')).toEqual({ loved: true, count: 4 })
  })

  it('sends signed-out visitors to sign in without calling the server', async () => {
    signedOut()
    const { seed, toggle, stateOf } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    await toggle('p1', 'feed')
    expect(push).toHaveBeenCalledWith('/login?redirect=/search')
    expect(setLove).not.toHaveBeenCalled()
    expect(stateOf('p1').loved).toBe(false)
  })

  it('sends guests (anonymous sessions) to sign in too', async () => {
    signedIn(true)
    const { seed, toggle } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    await toggle('p1', 'feed')
    expect(push).toHaveBeenCalledWith('/login?redirect=/search')
    expect(setLove).not.toHaveBeenCalled()
  })
})

describe('seed', () => {
  it('does not overwrite a product while a love request is in flight', async () => {
    let resolve!: (n: number) => void
    setLove.mockImplementation(() => new Promise<number>((r) => { resolve = r }))
    const { seed, toggle, stateOf } = useLoves(); seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    const p = toggle('p1', 'feed'); await flush()
    seed([{ id: 'p1', viewerLoved: false, loveCount: 4 }])
    expect(stateOf('p1').loved).toBe(true)
    resolve(5); await p
  })
})
