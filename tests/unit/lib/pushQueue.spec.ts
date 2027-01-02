// @vitest-environment node
/** The OneSignal/own switch, and the real send-push worker with the database, Google and Apple faked. */
import { describe, it, expect, vi, afterAll, beforeAll, beforeEach } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { pushProvider, sendPush, toPushJob, type PushDb } from '../../../supabase/functions/_shared/pushQueue'
import { pickText } from '../../../supabase/functions/_shared/push'

const NOW = Date.parse('2027-01-01T10:00:00Z')
const texts = { en: 'Hello', id: 'Halo', ms: 'Hai', zh: '您好', 'zh-Hant': '您好', 'zh-Hans': '你好' }

describe('pickText', () => {
  it.each([
    ['en', 'Hello'], ['id', 'Halo'], ['ms-bn', 'Hai'], ['zh', '您好'], ['zh-TW', '您好'], ['zh-CN', '你好'],
    ['ja', 'Hello'], [null, 'Hello'],
  ])('%s gets %s', (locale, text) => expect(pickText(texts, locale)).toBe(text))

  it('falls back from zh-Hans to zh when that is all there is', () => {
    expect(pickText({ en: 'Hello', zh: '您好' }, 'zh-CN')).toBe('您好')
  })
})

describe('toPushJob', () => {
  const payload = { headings: { en: 'a' }, contents: { en: 'b' } }

  it('keeps OneSignal timing: held until send_after, then valid for ttl', () => {
    const job = toPushJob('x', ['u1'], { ...payload, send_after: '2027-01-02T00:00:00Z', ttl: 3600 }, NOW)
    expect(job).toMatchObject({ user_ids: ['u1'], due_at: '2027-01-02T00:00:00.000Z', expires_at: '2027-01-02T01:00:00.000Z' })
  })

  it('opens data.link before url, like the app does', () => {
    expect(toPushJob('x', 'all', { ...payload, url: 'u', data: { link: 'l' } }, NOW)).toMatchObject({ user_ids: null, link: 'l' })
    expect(toPushJob('x', 'all', { ...payload, url: 'u', data: {} }, NOW).link).toBe('u')
  })
})

describe('sendPush', () => {
  const inserted: unknown[] = []
  const counted: unknown[] = []
  const db = (error: { message: string; code?: string } | null = null, phones: number | null = 0): PushDb => ({
    rpc: async (_name: string, args: unknown) => {
      counted.push(args)
      return { data: phones, error: phones === null ? { message: 'down' } : null }
    },
    from: () => ({
      insert: (row: unknown) => {
        inserted.push(row)
        return { select: () => ({ single: async () => ({ data: error ? null : { id: 'job-1' }, error }) }) }
      },
    }),
  })
  const oneSignal = vi.fn(async () => new Response('{"id":"os-1"}'))
  const run = (value: string | undefined, database = db()) => sendPush({
    db: database, provider: pushProvider(value), source: 's', audience: 'all',
    payload: { headings: { en: 'a' }, contents: { en: 'b' } }, oneSignal,
  })
  beforeEach(() => { inserted.length = counted.length = 0; oneSignal.mockClear() })

  it.each([undefined, '', 'onesignal', 'OWN', 'typo'])('%s: OneSignal only, our queue untouched', async (value) => {
    expect(await (await run(value)).json()).toEqual({ id: 'os-1' })
    expect(inserted).toEqual([])
  })

  it('both: queues it and answers with OneSignal', async () => {
    expect(await (await run('both')).json()).toEqual({ id: 'os-1' })
    expect(inserted).toHaveLength(1)
    expect(counted).toEqual([])
  })

  describe('both, and OneSignal has no phone for them', () => {
    const nobody = { id: '', errors: ['All included players are not subscribed'] }
    const toOne = (database: PushDb) => sendPush({
      db: database, provider: 'both', source: 's', audience: ['u1'], filters: { platform: 'ios' },
      payload: { headings: { en: 'a' }, contents: { en: 'b' } }, oneSignal,
    })
    beforeEach(() => { oneSignal.mockResolvedValueOnce(new Response(JSON.stringify(nobody))) })

    it('counts as sent when our own sender has one', async () => {
      expect(await (await toOne(db(null, 1))).json()).toEqual({ id: 'job-1' })
      expect(counted).toEqual([{ p_platform: 'ios', p_languages: null, p_pro: null, p_user_ids: ['u1'] }])
    })

    it.each([
      ['we have none either', db(null, 0)], ['we cannot tell', db(null, null)], ['our queue is broken', db({ message: 'down' }, 1)],
    ])('stays not sent when %s', async (_why, database) => {
      expect(await (await toOne(database)).json()).toEqual(nobody)
    })
  })

  it('both: a refusal by OneSignal is passed on, body included', async () => {
    oneSignal.mockResolvedValueOnce(new Response('{"errors":["bad"]}', { status: 400 }))
    const res = await run('both', db(null, 1))
    expect([res.status, await res.json()]).toEqual([400, { errors: ['bad'] }])
  })

  it('both: a broken queue never stops OneSignal', async () => {
    expect((await run('both', db({ message: 'down' }))).ok).toBe(true)
    expect(oneSignal).toHaveBeenCalledOnce()
  })

  it('own: never calls OneSignal, and reports a broken queue as a failure', async () => {
    expect(await (await run('own')).json()).toEqual({ id: 'job-1' })
    expect((await run('own', db({ message: 'down' }))).status).toBe(500)
    expect(oneSignal).not.toHaveBeenCalled()
  })

  it('own: repeating a message with the same id is not an error', async () => {
    const options = { provider: 'own' as const, source: 'x', audience: 'all' as const, payload: { headings: {}, contents: {} }, oneSignal }
    expect(await (await sendPush({ ...options, db: db({ message: 'duplicate', code: '23505' }), id: 'c1' })).json()).toEqual({ id: 'c1' })
    expect((await sendPush({ ...options, db: db({ message: 'duplicate', code: '23505' }) })).status).toBe(500)
  })
})

const state = vi.hoisted(() => ({
  batch: null as unknown, finished: null as Record<string, unknown> | null, ops: [] as Record<string, unknown>[],
  appleRow: null as unknown, saved: [] as unknown[],
  leaving: [] as string[], left: [] as string[], checkAt: undefined as string | null | undefined,
}))
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({
  createClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'claim_push_batch') return { data: state.batch, error: null }
      state.finished = args
      return { data: null, error: null }
    },
    from: () => ({
      select: () => ({ maybeSingle: async () => ({ data: state.appleRow }) }),
      upsert: async (row: unknown) => { state.saved.push(row) },
      insert: async (row: Record<string, unknown>) => { state.ops.push(row) },
      update: ({ onesignal_check_at }: { onesignal_check_at: string | null }) => ({
        lte: () => ({
          select: async () => {
            state.checkAt = onesignal_check_at
            return { data: state.leaving.map((token) => ({ token })), error: null }
          },
        }),
        eq: async (_column: string, token: string) => { state.left.push(token) },
      }),
    }),
  }),
}))

describe('send-push worker', () => {
  let handler: (req: Request) => Promise<Response>
  let env: Record<string, string>
  let calls: { url: string; headers: Record<string, string>; body: string }[] = []
  let answer: (url: string, body: string) => Response
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

  beforeAll(async () => {
    const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' })
    const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'pem' })
    env = {
      ONESIGNAL_APP_ID: 'app', ONESIGNAL_API_KEY: 'os-key',
      SUPABASE_URL: 'https://db.test', CRON_SECRET: 'cron', APNS_KEY: String(ec), APNS_KEY_ID: 'KEY1234567',
      FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: 'proj', client_email: 'p@test.invalid', private_key: rsa }),
    }
    vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => { handler = h } })
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push({ url, headers: init.headers as Record<string, string>, body: String(init.body) })
      return url.includes('oauth2') ? reply({ access_token: 'g', expires_in: 3600 }) : answer(url, String(init.body))
    })
    await import('../../../supabase/functions/send-push/index')
  })
  beforeEach(() => {
    calls = []
    Object.assign(state, { finished: null, ops: [], saved: [], appleRow: null, leaving: [], left: [], checkAt: undefined })
    answer = () => reply({})
  })

  const batch = (devices: unknown[], extra = {}) => ({
    id: 'job-1', source: 'test', headings: texts, contents: texts, link: 'myapp://home', image: null,
    collapse_id: null, expires_at: new Date(Date.now() + 3_600_000).toISOString(), devices, ...extra,
  })
  const run = (secret = 'cron') => handler(new Request('https://fn.test', { method: 'POST', headers: { 'x-cron-secret': secret } }))
  const phone = (platform: string, token: string, locale = 'en') => ({ platform, token, locale })

  it('refuses a caller without the secret', async () => {
    expect((await run('wrong')).status).toBe(401)
  })

  it('does nothing when nothing is due', async () => {
    state.batch = null
    expect(await (await run()).json()).toEqual({ nothing_due: true })
    expect(calls).toEqual([])
  })

  it('sends 500 phones once each, signing in to Google and Apple only once', async () => {
    state.batch = batch(Array.from({ length: 500 }, (_, i) => phone(i % 2 ? 'ios' : 'android', `t${i}`)))
    expect(await (await run()).json()).toMatchObject({ sent: 500, failed: 0 })
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1)
    expect(state.saved).toHaveLength(1)
    const reached = calls.map((c) => new URL(c.url).hostname.endsWith('.push.apple.com')
      ? c.url.split('/').pop() : c.url.includes('fcm.') ? JSON.parse(c.body).message.token : null).filter(Boolean)
    expect(new Set(reached).size).toBe(500)
    expect(reached).toHaveLength(500)
  })

  it('reuses the shared Apple token, and passes language, picture, expiry and replace id', async () => {
    state.appleRow = { value: 'shared', issued_at: new Date().toISOString() }
    state.batch = batch([phone('ios', 'i1', 'id'), phone('android', 'a1', 'zh-CN')], { image: 'https://x.test/p.jpg', collapse_id: 'chat_1' })
    await run()
    const ios = calls.find((c) => c.url.includes('apple'))!
    expect(ios.headers).toMatchObject({ authorization: 'bearer shared', 'apns-topic': 'com.rcreative.halalformosa.ios', 'apns-collapse-id': 'chat_1' })
    expect(Number(ios.headers['apns-expiration'])).toBeGreaterThan(Date.now() / 1000)
    expect(JSON.parse(ios.body)).toMatchObject({ aps: { alert: { title: 'Halo' }, 'mutable-content': 1 }, link: 'myapp://home' })
    const android = JSON.parse(calls.find((c) => c.url.includes('fcm.'))!.body).message
    expect(android.notification).toMatchObject({ title: '你好', image: 'https://x.test/p.jpg' })
    expect(android.android).toMatchObject({ notification: { tag: 'chat_1' } })
    expect(state.saved).toEqual([])
  })

  it('forgets phones that are gone without raising an alarm', async () => {
    state.batch = batch([phone('ios', 'gone'), phone('android', 'gone2'), phone('android', 'fake')])
    answer = (url, body) => url.includes('apple') ? reply({ reason: 'Unregistered' }, 410)
      : body.includes('gone2') ? reply({ error: { details: [{ errorCode: 'UNREGISTERED' }] } }, 404)
      : reply({ error: { status: 'INVALID_ARGUMENT', details: [{ fieldViolations: [{ field: 'message.token' }] }] } }, 400)
    await run()
    expect((state.finished!.p_dead as string[]).sort()).toEqual(['fake', 'gone', 'gone2'])
    expect(state.ops).toEqual([])
  })

  it('keeps the phone and records the reason when the fault is ours, never naming the token', async () => {
    state.batch = batch([phone('android', 'a1'), phone('ios', 'secret-token')])
    answer = (url) => {
      if (url.includes('apple')) throw new Error(`error sending request for url (${url})`)
      return reply({ error: { status: 'INVALID_ARGUMENT' } }, 400)
    }
    await run()
    expect(state.finished).toMatchObject({ p_sent: 0, p_failed: 2, p_dead: [] })
    expect(state.ops[0]).toMatchObject({ level: 'error', event: 'push_failed' })
    expect(JSON.stringify(state.ops)).not.toContain('secret-token')
  })

  describe('iPhones leaving OneSignal', () => {
    const load = async (provider?: string) => {
      vi.resetModules()
      if (provider) env.PUSH_PROVIDER = provider
      await import('../../../supabase/functions/send-push/index')
      delete env.PUSH_PROVIDER
      state.batch = null
    }
    const toOneSignal = () => calls.filter((c) => new URL(c.url).hostname === 'api.onesignal.com')
    afterAll(() => load())

    it('both: switches each one off, also those OneSignal never knew', async () => {
      await load('both')
      state.leaving = Array.from({ length: 12 }, (_, i) => `t${i}`)
      answer = (url) => url.endsWith('/t3') ? reply({ errors: [{ code: 'subscription-0' }] }, 404) : reply({}, 202)
      await run()
      expect(toOneSignal()).toHaveLength(12)
      expect(toOneSignal()[0]).toMatchObject({
        url: 'https://api.onesignal.com/apps/app/subscriptions_by_token/iOSPush/t0',
        headers: { Authorization: 'Key os-key' }, body: '{"subscription":{"enabled":false,"notification_types":-31}}',
      })
      expect(new Set(state.left).size).toBe(12)
      expect(state.ops).toEqual([])
    })

    it('both: a failure is tried again later, reported without the token, and does not stop a message', async () => {
      await load('both')
      state.leaving = ['busy', 'wrong-app', 'secret-token']
      state.batch = batch([phone('ios', 'i1')])
      answer = (url) => {
        if (url.endsWith('/secret-token')) throw new Error(`error sending request for url (${url})`)
        return url.endsWith('/busy') ? reply({}, 429) : url.endsWith('/wrong-app') ? reply({}, 404) : reply({})
      }
      expect(await (await run()).json()).toMatchObject({ sent: 1, failed: 0 })
      expect(state.left).toEqual([])
      expect(Date.parse(state.checkAt!)).toBeGreaterThan(Date.now() + 9 * 60_000)
      expect(state.ops).toHaveLength(1)
      expect(state.ops[0]).toMatchObject({ event: 'onesignal_switch_off_failed', detail: { reasons: { 404: 1, 429: 1 } } })
      expect(JSON.stringify(state.ops)).not.toContain('secret-token')
    })

    it('OneSignal only: leaves the phone on there and looks again later', async () => {
      await load()
      state.leaving = ['t1']
      await run()
      expect(toOneSignal()).toEqual([])
      expect(state.left).toEqual([])
      expect(state.checkAt).toEqual(expect.any(String))
    })

    it('own: nothing left to do', async () => {
      await load('own')
      state.leaving = ['t1']
      await run()
      expect(toOneSignal()).toEqual([])
      expect(state.checkAt).toBeNull()
    })
  })

  describe('phones whose app still has OneSignal inside', () => {
    const load = async (provider?: string) => {
      vi.resetModules()
      if (provider) env.PUSH_PROVIDER = provider
      await import('../../../supabase/functions/send-push/index')
      delete env.PUSH_PROVIDER
    }
    const old = (platform: string, token: string) => ({ ...phone(platform, token), old: true })
    afterAll(() => load())

    it('own: get it in the format OneSignal reads, link, picture and replace id included', async () => {
      await load('own')
      state.batch = batch([old('android', 'a1'), old('ios', 'i1'), phone('android', 'a2')], { image: 'https://x.test/p.jpg', collapse_id: 'chat_1' })
      expect(await (await run()).json()).toMatchObject({ sent: 3, failed: 0 })
      const google = calls.filter((c) => c.url.includes('fcm.')).map((c) => JSON.parse(c.body).message)
      const a1 = google.find((m) => m.token === 'a1')
      expect(a1.notification).toBeUndefined() // or an updated phone would show it twice
      expect(a1.android.notification).toBeUndefined()
      expect(a1.android).toMatchObject({ priority: 'HIGH', collapse_key: 'chat_1' })
      expect(a1.data).toEqual({ custom: '{"i":"job-1","a":{"link":"myapp://home"}}', title: 'Hello', alert: 'Hello', bicon: 'https://x.test/p.jpg' })
      const a2 = google.find((m) => m.token === 'a2')
      expect(a2.notification.title).toBe('Hello')
      expect(a2.data).toEqual({ link: 'myapp://home' })
      // An iPhone may have been updated since, so both formats are in there.
      expect(JSON.parse(calls.find((c) => c.url.includes('apple'))!.body)).toMatchObject({
        aps: { alert: { title: 'Hello' }, 'mutable-content': 1 }, link: 'myapp://home', image: 'https://x.test/p.jpg',
        custom: { i: 'job-1', a: { link: 'myapp://home' } }, att: { id: 'https://x.test/p.jpg' },
      })
    })

    it('own: a message without link and picture stays valid', async () => {
      await load('own')
      state.batch = batch([old('android', 'a1'), old('ios', 'i1')], { link: null })
      await run()
      expect(JSON.parse(calls.find((c) => c.url.includes('fcm.'))!.body).message.data).toEqual({ custom: '{"i":"job-1","a":{}}', title: 'Hello', alert: 'Hello' })
      expect(JSON.parse(calls.find((c) => c.url.includes('apple'))!.body)).not.toHaveProperty('att')
    })

    it.each(['both', undefined])('%s: are left to OneSignal, so nobody gets it twice', async (provider) => {
      await load(provider)
      state.batch = batch([old('android', 'a1'), old('ios', 'i1'), phone('android', 'a2')])
      expect(await (await run()).json()).toMatchObject({ sent: 1, failed: 0 })
      expect(state.finished).toMatchObject({ p_sent: 1, p_failed: 0 })
      const sends = calls.filter((c) => !c.url.includes('oauth2')) // the sign-in is random text
      expect(sends.map((c) => JSON.parse(c.body).message?.token)).toEqual(['a2'])
    })
  })

  it('tries once more when Google is busy', async () => {
    let n = 0
    state.batch = batch([phone('android', 'a1')])
    answer = () => (n++ === 0 ? reply({ error: { status: 'UNAVAILABLE' } }, 503) : reply({}))
    expect(await (await run()).json()).toMatchObject({ sent: 1, failed: 0 })
  })
})
