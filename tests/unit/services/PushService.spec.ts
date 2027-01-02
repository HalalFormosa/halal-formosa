/** Registering this phone for push notifications, and opening what a tapped one links to. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const phone = vi.hoisted(() => ({
  native: true, permission: 'granted', answer: 'granted', online: true, accepted: true as boolean,
  session: null as null | { user: { id: string; is_anonymous?: boolean } }, stored: null as null | { user: object },
  listeners: {} as Record<string, (event: any) => any>, restored: [] as (() => void)[], calls: [] as string[],
  locale: null as any, saved: [] as Record<string, unknown>[], logged: [] as unknown[][], opened: [] as string[], browser: [] as string[],
}))

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => phone.native, getPlatform: () => 'android' } }))
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (name: string, fn: () => void) => { phone.listeners[name] = fn },
    getInfo: async () => ({ version: '2.2.2' }),
  },
}))
vi.mock('@capacitor/browser', () => ({ Browser: { open: async ({ url }: { url: string }) => { phone.browser.push(url) } } }))
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    addListener: async (name: string, fn: (e: unknown) => void) => { phone.listeners[name] = fn },
    checkPermissions: async () => ({ receive: phone.permission }),
    requestPermissions: async () => { phone.calls.push('ask'); phone.permission = phone.answer; return { receive: phone.answer } },
    register: async () => { phone.calls.push('register') },
    createChannel: async ({ name }: { name: string }) => { phone.calls.push(`channel ${name}`) },
  },
}))
vi.mock('@/i18n', () => ({
  i18n: { global: { get locale() { return phone.locale }, t: () => `Notifications (${phone.locale.value})` } },
}))
vi.mock('@/plugins/supabaseClient', () => ({
  readStoredSession: async () => phone.stored,
  supabase: {
    auth: { getSession: async () => ({ data: { session: phone.session } }) },
    rpc: async (_name: string, args: Record<string, unknown>) => {
      phone.saved.push({ ...args, user: phone.session?.user.id ?? null })
      return { data: phone.accepted, error: null }
    },
  },
}))
vi.mock('@/services/ActivityLogService', () => ({ ActivityLogService: { log: (...args: unknown[]) => { phone.logged.push(args) } } }))
vi.mock('@/services/GuestScanService', () => ({ isGuestUser: (u: { is_anonymous?: boolean } | null) => !!u?.is_anonymous }))
vi.mock('@/utils/connectivity', () => ({
  isDeviceOnline: () => phone.online, onConnectivityRestored: (fn: () => void) => { phone.restored.push(fn) },
}))

let push: typeof import('@/services/PushService')

beforeEach(async () => {
  Object.assign(phone, {
    locale: ref('en'), // a new one each time, so an earlier test's service no longer listens
    native: true, permission: 'granted', answer: 'granted', online: true, accepted: true, session: { user: { id: 'u1' } },
    stored: null, listeners: {}, restored: [], calls: [], saved: [], logged: [], opened: [], browser: [],
  })
  vi.resetModules()
  push = await import('@/services/PushService')
})

const start = async () => {
  vi.useFakeTimers()
  const started = push.startPush((link) => { phone.opened.push(link) })
  await vi.advanceTimersByTimeAsync(2000)
  await started
  vi.useRealTimers()
}
/** The phone hands over its push address, as it does after register(). */
const giveToken = async (value = 'token-1') => { phone.listeners.registration({ value }); await push.syncPushDevice() }
const tap = (data: unknown) => phone.listeners.pushNotificationActionPerformed({ notification: { data } })

describe('starting', () => {
  it('does nothing on the website', async () => {
    phone.native = false
    await push.startPush(() => {})
    expect(phone.listeners).toEqual({})
  })

  it('names the Android channel and registers without asking again', async () => {
    await start()
    expect(phone.calls).toEqual(['channel Notifications (en)', 'register'])
    expect(phone.logged).toEqual([])
  })

  it.each([['granted', ['ask', 'register']], ['denied', ['ask']]])('asks a new user once: %s', async (answer, calls) => {
    Object.assign(phone, { permission: 'prompt', answer })
    await start()
    expect(phone.calls.slice(1)).toEqual(calls)
    expect(phone.logged).toEqual([['permission_result', { permission: 'push', status: answer, source: 'app_launch' }]])
  })

  it('leaves someone who refused alone, and registers once they allow it in the phone settings', async () => {
    phone.permission = 'denied'
    await start()
    await phone.listeners.resume({})
    expect(phone.calls).toEqual(['channel Notifications (en)'])
    phone.permission = 'granted'
    await phone.listeners.resume({})
    expect(phone.calls).toContain('register')
  })
})

describe('whose phone it is', () => {
  it('saves the phone with the app language, once', async () => {
    await start()
    await giveToken()
    await push.syncPushDevice()
    expect(phone.saved).toEqual([
      { p_token: 'token-1', p_platform: 'android', p_locale: 'en', p_app_version: '2.2.2', user: 'u1' },
    ])
  })

  it('follows sign-out, another account, and a new language', async () => {
    await start()
    await giveToken()
    phone.session = null
    await push.syncPushDevice()
    phone.session = { user: { id: 'u2' } }
    await push.syncPushDevice()
    phone.locale.value = 'id'
    await vi.waitFor(() => expect(phone.saved).toHaveLength(4))
    expect(phone.saved.map((s) => [s.user, s.p_locale])).toEqual([['u1', 'en'], [null, 'en'], ['u2', 'en'], ['u2', 'id']])
    expect(phone.calls).toContain('channel Notifications (id)')
  })

  it('does not unlink the phone when the login is only out of reach for a moment', async () => {
    await start()
    await giveToken()
    Object.assign(phone, { session: null, stored: { user: {} } })
    await push.syncPushDevice()
    expect(phone.saved).toHaveLength(1)
  })

  it('waits for a connection', async () => {
    phone.online = false
    await start()
    await giveToken()
    expect(phone.saved).toEqual([])
    phone.online = true
    phone.restored.forEach((fn) => fn())
    await push.syncPushDevice()
    expect(phone.saved).toHaveLength(1)
  })

  it('tries again later when the server takes no more new phones', async () => {
    phone.accepted = false
    await start()
    await giveToken()
    const before = phone.saved.length
    phone.accepted = true
    await push.syncPushDevice()
    await push.syncPushDevice()
    expect(phone.saved).toHaveLength(before + 1)
  })
})

describe('tapping a notification', () => {
  beforeEach(start)

  it('opens our own links in the app', () => {
    tap({ link: 'myapp://place/9' })
    tap({ link: 'https://halalformosa.com/news/3' })
    expect(phone.opened).toEqual(['myapp://place/9', 'https://halalformosa.com/news/3'])
    expect(phone.logged[0]).toEqual(['push_open', { link: 'myapp://place/9' }])
  })

  it('opens another website in the browser, and nothing that is not https', () => {
    tap({ link: 'https://example.com/offer' })
    tap({ link: 'javascript:alert(1)' })
    tap({})
    expect(phone.browser).toEqual(['https://example.com/offer'])
    expect(phone.opened).toEqual([])
  })
})
