// @vitest-environment node
/** The notifications admins write in the console: the real send-campaign-push with OneSignal and the database faked. */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { lastBroadcast, readAnswer, toOneSignalAudience, toPayload } from '../../../supabase/functions/send-campaign-push/campaign'

const everyone = { platform: null, languages: null, pro: null, user_ids: null }
const text = { headings: { en: 'Hi' }, contents: { en: 'There' } }

describe('who gets it', () => {
  it.each([
    ['everyone', {}, { included_segments: ['All'] }],
    ['iPhones', { platform: 'ios' as const }, { included_segments: ['All'], isIos: true }],
    ['Android', { platform: 'android' as const }, { included_segments: ['All'], isAndroid: true }],
    ['languages and Pro', { languages: ['id', 'ms'], pro: true }, { filters: [
      { field: 'language', relation: 'in_array', value: 'id,ms' }, { field: 'tag', key: 'pro_subscriber', relation: '=', value: 'true' }] }],
    ['not Pro, signed-out phones included, in one language', { languages: ['id'], pro: false }, { filters: [
      { field: 'language', relation: 'in_array', value: 'id' }, { field: 'tag', key: 'pro_subscriber', relation: '=', value: 'false' },
      { operator: 'OR' },
      { field: 'language', relation: 'in_array', value: 'id' }, { field: 'tag', key: 'pro_subscriber', relation: 'not_exists' }] }],
    ['people', { user_ids: ['u1'] }, { include_aliases: { external_id: ['u1'] }, target_channel: 'push' }],
  ])('%s', (_, filter, expected) => expect(toOneSignalAudience({ ...everyone, ...filter })).toEqual(expected))
})

describe('toPayload', () => {
  it('opens app pages in the app and web pages in the browser', () => {
    expect(toPayload({ ...text, image: null, link: 'myapp://news/1' })).toEqual({ ...text, url: 'myapp://news/1', data: { link: 'myapp://news/1' } })
    expect(toPayload({ ...text, image: 'https://x/p.jpg', link: 'https://x' })).toEqual({ ...text, url: 'https://x', big_picture: 'https://x/p.jpg' })
    expect(toPayload({ ...text, image: null, link: null })).toEqual(text)
  })
})

describe('lastBroadcast', () => {
  const all = { isIos: true, isAndroid: true, successful: 2136, platform_delivery_stats: { ios: { successful: 836 }, android: { successful: 1300 } } }
  const list = [{ ...all, successful: 1, include_aliases: { external_id: ['u'] } }, { ...all, successful: 9, filters: [{}] }, { ...all, successful: 0 }, all]
  it('skips messages to people and groups', () => {
    expect(lastBroadcast(list, null)).toBe(2136)
    expect(lastBroadcast(list, 'ios')).toBe(836)
    expect(lastBroadcast([], null)).toBeNull()
  })
})

it('reads OneSignal answers', () => {
  expect(readAnswer(200, { id: 'n1' })).toEqual({ result: 'sent', id: 'n1' })
  expect(readAnswer(200, { id: '', errors: ['All included players are not subscribed'] }).result).toBe('failed')
  expect(readAnswer(400, { errors: ['bad'] })).toEqual({ result: 'failed', error: 'Refused (400): ["bad"]' })
  expect(readAnswer(503, null).result).toBe('retry')
})

type Row = Record<string, unknown>
const state = vi.hoisted(() => ({
  due: [] as Record<string, unknown>[], updates: [] as Record<string, unknown>[], inserts: [] as Record<string, unknown>[],
  recent: [] as Record<string, unknown>[], roles: [] as unknown[],
}))
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({
  createClient: () => ({
    auth: { getUser: async (token: string) => ({ data: { user: token ? { id: 'admin-1' } : null } }) },
    rpc: async (name: string) => ({ data: name === 'count_push_devices' ? 1 : state.due.shift() ?? null, error: null }),
    from: (table: string) => {
      const query: Row = {}
      for (const method of ['select', 'eq', 'not', 'gt', 'order']) query[method] = () => query
      query.limit = async () => ({ data: table === 'user_roles' ? state.roles : state.recent, error: null })
      query.update = (row: Row) => ({ eq: async (_: string, id: string) => { state.updates.push({ id, ...row }); return { error: null } } })
      query.insert = (row: Row) => {
        state.inserts.push(row)
        return Object.assign(Promise.resolve({ error: null }), { select: () => ({ single: async () => ({ data: { id: row.id }, error: null }) }) })
      }
      return query
    },
  }),
}))

describe('send-campaign-push', () => {
  let handler: (req: Request) => Promise<Response>
  let calls: { url: string; body: Row | null }[] = []
  let answer: () => Response
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
  const jwt = (aal: string) => `h.${btoa(JSON.stringify({ aal }))}.s`
  const ask = (body: unknown, headers: Record<string, string> = { authorization: `Bearer ${jwt('aal2')}` }) =>
    handler(new Request('https://fn.test', { method: 'POST', headers, body: JSON.stringify(body) }))
  const cron = () => ask({}, { 'x-cron-secret': 'cron' })

  const env: Record<string, string> = {}

  beforeAll(async () => {
    Object.assign(env, { SUPABASE_URL: 'https://db.test', CRON_SECRET: 'cron', ONESIGNAL_API_KEY: 'k', ONESIGNAL_APP_ID: 'app' })
    vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => { handler = h } })
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push({ url, body: init.body ? JSON.parse(String(init.body)) : null })
      return answer()
    })
    await import('../../../supabase/functions/send-campaign-push/index')
  })
  beforeEach(() => {
    calls = []
    Object.assign(state, { due: [], updates: [], inserts: [], recent: [], roles: [{ role: 'admin' }] })
    answer = () => reply({ id: 'n1' })
  })
  const campaign = { id: 'c1', ...text, image: null, link: null, ...everyone }

  it('sends what is due once, with the campaign id as the repeat guard', async () => {
    state.due = [campaign]
    expect(await (await cron()).json()).toEqual({ handled: 1 })
    expect(calls).toHaveLength(1)
    expect(calls[0].body).toEqual({ app_id: 'app', included_segments: ['All'], ...text, idempotency_key: 'c1' })
    expect(state.updates).toMatchObject([{ id: 'c1', status: 'sent', onesignal_id: 'n1' }])
  })

  it('leaves it for another try when OneSignal is down', async () => {
    state.due = [campaign]
    answer = () => { throw new Error('offline') }
    await cron()
    expect(state.updates).toEqual([])
  })

  it('records a refusal and raises an alarm', async () => {
    state.due = [campaign]
    answer = () => reply({ errors: ['bad picture'] }, 400)
    await cron()
    expect(state.updates).toMatchObject([{ status: 'failed', error: 'Refused (400): ["bad picture"]' }])
    expect(state.inserts).toMatchObject([{ event: 'campaign_push_failed' }])
  })

  it('both: counts as sent when only our own sender has their phone, without a OneSignal id to ask numbers for', async () => {
    vi.resetModules()
    env.PUSH_PROVIDER = 'both'
    await import('../../../supabase/functions/send-campaign-push/index')
    state.due = [{ ...campaign, user_ids: ['u1'] }]
    answer = () => reply({ id: '', errors: ['All included players are not subscribed'] })
    await cron()
    expect(state.inserts).toMatchObject([{ id: 'c1', source: 'campaign', user_ids: ['u1'] }])
    expect(state.updates).toMatchObject([{ id: 'c1', status: 'sent', onesignal_id: null }])
    vi.resetModules()
    delete env.PUSH_PROVIDER
    await import('../../../supabase/functions/send-campaign-push/index')
  })

  it('refuses people who are not admins, and admins without two-factor', async () => {
    expect((await ask({ action: 'test', ...text }, {})).status).toBe(403)
    expect((await ask({ action: 'test', ...text }, { 'x-cron-secret': 'wrong' })).status).toBe(403)
    expect(await (await ask({ action: 'test', ...text }, { authorization: `Bearer ${jwt('aal1')}` })).json()).toEqual({ error: 'mfa_required' })
    state.roles = []
    expect((await ask({ action: 'test', ...text })).status).toBe(403)
    expect(calls).toEqual([])
  })

  it('a test goes only to the admin, whatever the request says', async () => {
    await ask({ action: 'test', ...text, user_ids: ['someone-else'], platform: 'ios' })
    expect(calls[0].body).toEqual({ app_id: 'app', include_aliases: { external_id: ['admin-1'] }, target_channel: 'push', ...text })
    answer = () => reply({ id: '', errors: ['not subscribed'] })
    expect(await (await ask({ action: 'test', ...text })).json()).toMatchObject({ error: 'no_phone' })
    expect((await ask({ action: 'test', headings: { en: '' }, contents: {} })).status).toBe(400)
  })

  it('says about how many phones it reaches, without sending', async () => {
    answer = () => reply({ notifications: [{ isIos: true, isAndroid: true, successful: 2136, filters: null }] })
    expect(await (await ask({ action: 'reach' })).json()).toEqual({ phones: 2136, basis: 'about' })
    expect(await (await ask({ action: 'reach', pro: true })).json()).toEqual({ phones: 2136, basis: 'at_most' })
    expect(await (await ask({ action: 'reach', user_ids: ['u'] })).json()).toEqual({ phones: null, basis: 'people' })
    expect(calls.every((c) => c.body === null)).toBe(true)
  })

  it('fetches numbers only for notifications that need it', async () => {
    const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
    state.recent = [
      { id: 'new', onesignal_id: 'a', sent_at: ago(3_600_000), stats_at: null },
      { id: 'just-checked', onesignal_id: 'b', sent_at: ago(3_600_000), stats_at: ago(1000) },
      { id: 'old', onesignal_id: 'c', sent_at: ago(5 * 86_400_000), stats_at: ago(3_600_000) },
    ]
    answer = () => reply({ successful: 10, failed: 1, errored: 2, converted: 3 })
    expect(await (await ask({ action: 'stats' })).json()).toEqual({ updated: 1 })
    expect(state.updates).toMatchObject([{ id: 'new', sent: 10, failed: 3, opened: 3 }])
  })
})
