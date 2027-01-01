// @vitest-environment node
/** Runs the real push-test handler and sender with OneSignal, Google and Apple faked. */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = (k: typeof rsa.privateKey) => k.export({ type: 'pkcs8', format: 'pem' }).toString()

const ANDROID = '11111111-1111-4111-8111-111111111111'
const IPHONE = '22222222-2222-4222-8222-222222222222'
const PERSON = '33333333-3333-4333-8333-333333333333'

type Handler = (req: Request) => Promise<Response>
type Call = { url: string; headers: Record<string, string>; body: string }
let handler: Handler
let calls: Call[] = []
let fcmReply: () => Response
let apnsReply: () => Response

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const sent = (host: string) => calls.filter((c) => c.url.includes(host))

beforeAll(async () => {
  const env: Record<string, string> = {
    CRON_SECRET: 'cron',
    ONESIGNAL_API_KEY: 'os-key',
    ONESIGNAL_APP_ID: 'app',
    FCM_SERVICE_ACCOUNT: JSON.stringify({
      project_id: 'proj', client_email: 'push@test.invalid', private_key: pem(rsa.privateKey),
    }),
    // As it looks after pasting into a one-line box: no line breaks left.
    APNS_KEY: pem(ec.privateKey).replace(/\n/g, ' '),
    APNS_KEY_ID: ' KEY1234567 ',
  }
  let served: Handler | undefined
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { served = h } })
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push({ url, headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? '') })
    if (url.endsWith('/user/identity')) return reply({ identity: { onesignal_id: 'os-user' } })
    if (url.includes('api.onesignal.com')) {
      return reply({
        subscriptions: [
          { id: ANDROID, type: 'AndroidPush', token: 'android-token', enabled: true, device_model: 'ASUS' },
          { id: IPHONE, type: 'iOSPush', token: 'abc123', enabled: true, device_model: 'iPhone15,2' },
          { id: 'mail', type: 'Email', token: 'someone@test.invalid', enabled: true },
        ],
      })
    }
    if (url.includes('oauth2')) return reply({ access_token: 'google-token', expires_in: 3600 })
    return url.includes('fcm.googleapis.com') ? fcmReply() : apnsReply()
  })
  await import('../../../supabase/functions/push-test/index')
  handler = served!
})

beforeEach(() => {
  calls = []
  fcmReply = () => reply({ name: 'projects/proj/messages/1' })
  apnsReply = () => new Response(null, { status: 200 })
})

const post = async (body: unknown, secret = 'cron') => {
  const res = await handler(new Request('https://fn.test', {
    method: 'POST', headers: { 'x-cron-secret': secret }, body: JSON.stringify(body),
  }))
  const text = await res.text()
  return { status: res.status, text, body: text.startsWith('{') ? JSON.parse(text) : null }
}

describe('push-test', () => {
  it('refuses a caller without the secret', async () => {
    expect((await post({ subscription_id: ANDROID, send: true }, 'wrong')).status).toBe(401)
    expect(calls).toEqual([])
  })

  it('lists phones only, without their tokens or email, and sends nothing', async () => {
    const res = await post({ user_id: PERSON })
    expect(res.body.phones.map((p: { id: string }) => p.id)).toEqual([ANDROID, IPHONE])
    expect(res.text).not.toMatch(/android-token|abc123|someone@/)
    expect(sent('fcm.googleapis.com').length + sent('push.apple.com').length).toBe(0)
  })

  it('will not send to a person, only to one named device', async () => {
    expect((await post({ user_id: PERSON, send: true })).status).toBe(400)
    expect((await post({ subscription_id: '../users', send: true })).status).toBe(400)
    expect(calls).toEqual([])
  })

  it('sends an Android push to that one device through Google', async () => {
    const res = await post({ subscription_id: ANDROID, send: true })
    expect(res.body).toMatchObject({ type: 'AndroidPush', ok: true, status: 200 })
    expect(sent('push.apple.com')).toEqual([])
    const [call] = sent('fcm.googleapis.com')
    expect(call.url).toBe('https://fcm.googleapis.com/v1/projects/proj/messages:send')
    expect(call.headers.Authorization).toBe('Bearer google-token')
    expect(JSON.parse(call.body).message).toMatchObject({ token: 'android-token', data: { link: 'myapp://home' } })
  })

  it('sends an iPhone push to Apple with a correctly signed key, even if pasting lost its line breaks', async () => {
    const res = await post({ subscription_id: IPHONE, send: true })
    expect(res.body).toMatchObject({ type: 'iOSPush', ok: true, status: 200 })
    expect(sent('fcm.googleapis.com')).toEqual([])
    const [call] = sent('push.apple.com')
    expect(call.url).toBe('https://api.push.apple.com/3/device/abc123')
    expect(call.headers['apns-topic']).toBe('com.rcreative.halalformosa.ios')
    const [header, claims, signature] = call.headers.authorization.replace('bearer ', '').split('.')
    expect(JSON.parse(Buffer.from(header, 'base64url').toString())).toEqual({ alg: 'ES256', kid: 'KEY1234567' })
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString()).iss).toBe('W88L54499Q')
    expect(verify(
      'sha256', Buffer.from(`${header}.${claims}`),
      { key: createPublicKey(ec.privateKey), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'),
    )).toBe(true)
  })

  it("passes on Google's and Apple's own error codes", async () => {
    fcmReply = () => reply({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, 404)
    apnsReply = () => reply({ reason: 'BadDeviceToken' }, 400)
    expect((await post({ subscription_id: ANDROID, send: true })).body).toMatchObject({ ok: false, reason: 'UNREGISTERED' })
    expect((await post({ subscription_id: IPHONE, send: true })).body).toMatchObject({ ok: false, reason: 'BadDeviceToken' })
  })
})
