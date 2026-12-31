import { describe, expect, it, vi } from 'vitest'
import { noticeAllowed } from '../../supabase/functions/_shared/noticeLimit'

describe('noticeAllowed', () => {
  it('never limits admins or internal calls', async () => {
    const take = vi.fn()
    expect(await noticeAllowed({ userId: null, isAdmin: true }, take)).toBe(true)
    expect(take).not.toHaveBeenCalled()
  })

  it('counts everyone else against their own share', async () => {
    const take = vi.fn().mockResolvedValue({ data: true, error: null })
    expect(await noticeAllowed({ userId: 'u1', isAdmin: false }, take)).toBe(true)
    expect(take).toHaveBeenCalledWith('u1')
  })

  it('refuses past the cap and when the check is broken', async () => {
    const caller = { userId: null, isAdmin: false }
    expect(await noticeAllowed(caller, async () => ({ data: false, error: null }))).toBe(false)
    expect(await noticeAllowed(caller, async () => ({ data: null, error: { message: 'missing' } }))).toBe(false)
  })
})
