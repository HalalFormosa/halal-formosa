import { describe, it, expect, vi, beforeEach } from 'vitest'
import { pushOrBack } from '@/utils/pushOrBack'

const router = { push: vi.fn(), back: vi.fn() }
const setBack = (back: string | null) => window.history.replaceState({ back }, '')

describe('pushOrBack', () => {
  beforeEach(() => { router.push.mockReset(); router.back.mockReset() })

  it('goes back when the target is the screen just left', () => {
    setBack('/store/chat/abc')
    pushOrBack(router, '/store/chat/abc')
    expect(router.back).toHaveBeenCalledTimes(1)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('ignores query strings when comparing', () => {
    setBack('/store/receipt/o1?from=chat')
    pushOrBack(router, '/store/receipt/o1')
    expect(router.back).toHaveBeenCalled()
  })

  it('pushes when the target is a different screen', () => {
    setBack('/store/product/p1')
    pushOrBack(router, '/store/chat/abc')
    expect(router.push).toHaveBeenCalledWith('/store/chat/abc')
    expect(router.back).not.toHaveBeenCalled()
  })

  it('pushes when there is no screen behind', () => {
    setBack(null)
    pushOrBack(router, '/store/chat/abc')
    expect(router.push).toHaveBeenCalled()
  })

  it('does not treat a different id as the same screen', () => {
    setBack('/store/chat/abc')
    pushOrBack(router, '/store/chat/abcd')
    expect(router.push).toHaveBeenCalled()
  })
})
