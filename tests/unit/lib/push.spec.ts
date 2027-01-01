// @vitest-environment node
/** Runs the real sender (_shared/push.ts) with Google and Apple faked. The queue worker is in pushQueue.spec.ts. */
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest'
import { createPublicKey, generateKeyPairSync, verify } from 'node:crypto'
import { apnsJwt, fcmAccessToken, sendApns, sendFcm } from '../../../supabase/functions/_shared/push'

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = (k: typeof rsa.privateKey) => k.export({ type: 'pkcs8', format: 'pem' }).toString()
const account = { project_id: 'proj', client_email: 'push@test.invalid', private_key: pem(rsa.privateKey) }
const message = { title: 'Hello', body: 'Text', link: 'myapp://home' }

type Call = { url: string; headers: Record<string, string>; body: string }
let calls: Call[] = []
let answer: () => Response

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
  calls.push({ url, headers: (init.headers ?? {}) as Record<string, string>, body: String(init.body ?? '') })
  return new URL(url).hostname === 'oauth2.googleapis.com'
    ? reply({ access_token: 'google-token', expires_in: 3600 }) : answer()
})
afterAll(() => { vi.unstubAllGlobals() })

beforeEach(() => {
  calls = []
  answer = () => reply({})
})

const signedBy = (jwt: string, key: Parameters<typeof verify>[2]) => {
  const [header, claims, signature] = jwt.split('.')
  expect(verify('sha256', Buffer.from(`${header}.${claims}`), key, Buffer.from(signature, 'base64url'))).toBe(true)
  return [header, claims].map((part) => JSON.parse(Buffer.from(part, 'base64url').toString()))
}

describe('push sender', () => {
  it('signs in to Google with a correctly signed key, and sends to that one Android phone', async () => {
    const token = await fcmAccessToken(account)
    expect(token).toBe('google-token')
    const [, claims] = signedBy(new URLSearchParams(calls[0].body).get('assertion')!, createPublicKey(rsa.privateKey))
    expect(claims).toMatchObject({ iss: 'push@test.invalid', aud: 'https://oauth2.googleapis.com/token' })

    expect(await sendFcm('proj', token, 'android-token', message)).toEqual({ ok: true, status: 200, reason: '', dead: false })
    expect(calls).toHaveLength(2)
    expect(calls[1].url).toBe('https://fcm.googleapis.com/v1/projects/proj/messages:send')
    expect(calls[1].headers.Authorization).toBe('Bearer google-token')
    expect(JSON.parse(calls[1].body).message).toMatchObject({
      token: 'android-token', notification: { title: 'Hello', body: 'Text' }, data: { link: 'myapp://home' },
    })
  })

  it('sends an iPhone push to Apple with a correctly signed key, even if pasting lost its line breaks', async () => {
    const jwt = await apnsJwt({
      key: pem(ec.privateKey).replace(/\n/g, ' '), keyId: 'KEY1234567', teamId: 'TEAM123456', bundleId: 'app.test',
    })
    const [header, claims] = signedBy(jwt.value, { key: createPublicKey(ec.privateKey), dsaEncoding: 'ieee-p1363' })
    expect(header).toEqual({ alg: 'ES256', kid: 'KEY1234567' })
    expect(claims.iss).toBe('TEAM123456')

    answer = () => new Response(null, { status: 200 })
    expect(await sendApns('app.test', jwt.value, 'abc123', message)).toMatchObject({ ok: true, status: 200 })
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://api.push.apple.com/3/device/abc123')
    expect(calls[0].headers).toMatchObject({ authorization: `bearer ${jwt.value}`, 'apns-topic': 'app.test' })
  })

  it("passes on Google's and Apple's own error codes", async () => {
    answer = () => reply({ error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } }, 404)
    expect(await sendFcm('proj', 't', 'a', message)).toEqual({ ok: false, status: 404, reason: 'UNREGISTERED', dead: true })
    answer = () => reply({ reason: 'BadDeviceToken' }, 400)
    expect(await sendApns('app.test', 'j', 'i', message)).toEqual({ ok: false, status: 400, reason: 'BadDeviceToken', dead: true })
  })
})
