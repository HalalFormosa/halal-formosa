import { apnsJwt, fcmAccessToken, sendApns, sendFcm, type ApnsConfig, type PushResult, type ServiceAccount } from '../_shared/push.ts'

// TEMPORARY: proves we can push to one of our own phones without OneSignal. Delete it after the test
// (docs/plans/push-without-onesignal.md, Phase 0).
//
// POST { "user_id": "<our user id>" }                 lists that person's phones, sends nothing
// POST { "subscription_id": "<OneSignal device id>" } lists the phones of that device's owner, sends nothing
// POST { "subscription_id": "...", "send": true }     sends one fixed message to that one device
//
// Auth: `x-cron-secret` header == CRON_SECRET. Deploy with --no-verify-jwt.
// It can never reach more than one device per call, the text is fixed, and device tokens are never returned.

const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''
const ONESIGNAL_API_KEY = Deno.env.get('ONESIGNAL_API_KEY') || Deno.env.get('ONESIGNAL_REST_API_KEY') || ''
const ONESIGNAL_APP_ID = Deno.env.get('ONESIGNAL_APP_ID') ?? ''

const MESSAGE = {
  title: 'Halal Formosa test',
  body: 'This push was sent without OneSignal.',
  link: 'myapp://home',
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i

type Subscription = {
  id: string; type: string; token: string; enabled: boolean
  device_model?: string; device_os?: string; app_version?: string
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function oneSignal(path: string) {
  const res = await fetch(`https://api.onesignal.com/apps/${ONESIGNAL_APP_ID}/${path}`, {
    headers: { Authorization: `Key ${ONESIGNAL_API_KEY}` },
  })
  if (!res.ok) throw new Error(`onesignal_lookup_failed: ${res.status}`)
  return await res.json()
}

async function phonesOf(userId: string, subscriptionId: string): Promise<Subscription[]> {
  let owner = `external_id/${userId}`
  if (subscriptionId) {
    const { identity } = await oneSignal(`subscriptions/${subscriptionId}/user/identity`)
    owner = `onesignal_id/${identity.onesignal_id}`
  }
  const { subscriptions } = await oneSignal(`users/by/${owner}`)
  return ((subscriptions ?? []) as Subscription[]).filter((s) => s.type === 'iOSPush' || s.type === 'AndroidPush')
}

async function sendTo(phone: Subscription): Promise<PushResult> {
  if (phone.type === 'AndroidPush') {
    const account = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') || 'null') as ServiceAccount | null
    if (!account) throw new Error('FCM_SERVICE_ACCOUNT is not set')
    return await sendFcm(account.project_id, await fcmAccessToken(account), phone.token, MESSAGE)
  }
  const config: ApnsConfig = {
    key: Deno.env.get('APNS_KEY') ?? '',
    keyId: (Deno.env.get('APNS_KEY_ID') ?? '').trim(),
    teamId: 'W88L54499Q',
    bundleId: 'com.rcreative.halalformosa.ios',
  }
  if (!config.key || !config.keyId) throw new Error('APNS_KEY or APNS_KEY_ID is not set')
  return await sendApns(config.bundleId, (await apnsJwt(config)).value, phone.token, MESSAGE)
}

Deno.serve(async (req: Request) => {
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }
  const input = await req.json().catch(() => ({}))
  const userId = String(input.user_id ?? '')
  const subscriptionId = String(input.subscription_id ?? '')
  if (!UUID.test(subscriptionId || userId)) return json({ error: 'user_id or subscription_id is required' }, 400)
  if (input.send === true && !subscriptionId) return json({ error: 'sending needs a subscription_id' }, 400)

  try {
    const phones = await phonesOf(userId, subscriptionId)
    if (input.send !== true) {
      return json({
        phones: phones.map(({ id, type, enabled, device_model, device_os, app_version }) =>
          ({ id, type, enabled, device_model, device_os, app_version })),
      })
    }
    const phone = phones.find((p) => p.id === subscriptionId)
    if (!phone?.token) return json({ error: 'that device has no push token' }, 404)
    const started = Date.now()
    const result = await sendTo(phone)
    return json({ type: phone.type, device_model: phone.device_model, ...result, ms: Date.now() - started })
  } catch (e) {
    // Details, connection errors included (Apple needs HTTP/2), go to the function log, not the caller.
    console.error('push-test failed', e)
    return json({ error: 'push_test_failed' }, 502)
  }
})
