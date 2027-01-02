import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import {
  APNS_TOKEN_SECONDS, apnsJwt, fcmAccessToken, pickText, sendApns, sendFcm,
  type PushMessage, type PushResult, type ServiceAccount,
} from '../_shared/push.ts'
import { pushProvider } from '../_shared/pushQueue.ts'

// Sends the messages in push_jobs straight to Google and Apple, one group of phones per call. The database calls
// this when a message is due (push_kick) and again after each group until everyone is done.
// Each phone gets a message at most once: claim_push_batch saves the progress before anything is sent.
// Also switches iPhones that now belong to us off in OneSignal, or they would get everything twice.
// Auth: `x-cron-secret` header == CRON_SECRET. Deploy with --no-verify-jwt.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const LEGACY_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
function readSecretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
    if (typeof key === 'string' && key !== '') return key
  } catch { /* fall through to the legacy key */ }
  return ''
}
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''
const APNS_TEAM_ID = 'W88L54499Q'
const IOS_BUNDLE_ID = 'com.rcreative.halalformosa.ios'

const ONESIGNAL_API_KEY = Deno.env.get('ONESIGNAL_API_KEY') ?? ''
const ONESIGNAL_APP_ID = Deno.env.get('ONESIGNAL_APP_ID') ?? ''
const PUSH_PROVIDER = pushProvider(Deno.env.get('PUSH_PROVIDER'))
const ONESIGNAL_RETRY_MS = 10 * 60_000

const GROUP_SIZE = 500
const AT_ONCE = 50

// old: added from OneSignal's list, so the app on it still has OneSignal inside
type Device = { token: string; platform: 'ios' | 'android'; locale: string | null; old?: boolean }
type Batch = {
  id: string; source: string; headings: Record<string, string>; contents: Record<string, string>
  link: string | null; image: string | null; collapse_id: string | null; expires_at: string; devices: Device[]
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const db = createClient(SUPABASE_URL, readSecretKey() || LEGACY_SERVICE_ROLE)

async function appleToken(): Promise<string> {
  const { data } = await db.from('push_apple_token').select('value, issued_at').maybeSingle()
  if (data && Date.now() - Date.parse(data.issued_at) < APNS_TOKEN_SECONDS * 1000) return data.value
  const key = Deno.env.get('APNS_KEY') ?? ''
  const keyId = (Deno.env.get('APNS_KEY_ID') ?? '').trim()
  if (!key || !keyId) throw new Error('apns_key_not_set')
  const { value, issuedAt } = await apnsJwt({ key, keyId, teamId: APNS_TEAM_ID, bundleId: IOS_BUNDLE_ID })
  await db.from('push_apple_token').upsert({ id: true, value, issued_at: new Date(issuedAt * 1000).toISOString() })
  return value
}

async function googleAccess(): Promise<{ projectId: string; accessToken: string }> {
  const account = JSON.parse(Deno.env.get('FCM_SERVICE_ACCOUNT') || 'null') as ServiceAccount | null
  if (!account) throw new Error('fcm_service_account_not_set')
  return { projectId: account.project_id, accessToken: await fcmAccessToken(account) }
}

async function sendGroup(batch: Batch) {
  // Signed in once per group, and only for the kinds of phone that are in it.
  let apple: Promise<string> | undefined
  let google: ReturnType<typeof googleAccess> | undefined
  const deliver = async (device: Device): Promise<PushResult> => {
    const message: PushMessage = {
      title: pickText(batch.headings, device.locale),
      body: pickText(batch.contents, device.locale),
      link: batch.link,
      image: batch.image,
      collapseId: batch.collapse_id,
      expiresAt: Math.floor(Date.parse(batch.expires_at) / 1000),
      oneSignalId: device.old ? batch.id : undefined,
    }
    if (device.platform === 'ios') return await sendApns(IOS_BUNDLE_ID, await (apple ??= appleToken()), device.token, message)
    const { projectId, accessToken } = await (google ??= googleAccess())
    return await sendFcm(projectId, accessToken, device.token, message)
  }

  let sent = 0
  const dead: string[] = []
  const reasons: Record<string, number> = {}
  const waiting = [...batch.devices]
  const worker = async () => {
    for (let device = waiting.shift(); device; device = waiting.shift()) {
      let reason: string
      try {
        let result = await deliver(device)
        if (result.status === 429 || result.status >= 500) { // busy: the message was refused, so one more try is safe
          await new Promise((resolve) => setTimeout(resolve, 1000))
          result = await deliver(device)
        }
        if (result.ok) { sent++; continue }
        if (result.dead) dead.push(device.token)
        reason = result.reason
      } catch (e) {
        reason = String(e).replace(device.token, '(token)').slice(0, 120) // a connection error names the full address
      }
      reasons[reason] = (reasons[reason] ?? 0) + 1
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, worker))
  return { sent, failed: batch.devices.length - sent, dead, reasons }
}

/** Empty when OneSignal no longer sends to this iPhone, otherwise the reason it might. */
async function switchOffInOneSignal(token: string): Promise<string> {
  try {
    const res = await fetch(`https://api.onesignal.com/apps/${ONESIGNAL_APP_ID}/subscriptions_by_token/iOSPush/${token}`, {
      method: 'PATCH',
      headers: { Authorization: `Key ${ONESIGNAL_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: { enabled: false, notification_types: -31 } }), // -31 = switched off by the API
    })
    if (res.ok) return ''
    const code = (await res.json().catch(() => null))?.errors?.[0]?.code
    // subscription-0: OneSignal never knew this phone
    return res.status === 404 && code === 'subscription-0' ? '' : `${res.status} ${code ?? ''}`.trim()
  } catch (e) {
    return String(e).replaceAll(token, '(token)').slice(0, 120)
  }
}

/** Never throws: a problem here must not stop a message. */
async function leaveOneSignal() {
  // Only 'both' sends through both. With 'onesignal' the phone must stay on there, so it simply comes back later;
  // with 'own' OneSignal sends nothing any more.
  const now = Date.now()
  const { data, error } = await db.from('push_devices')
    .update({ onesignal_check_at: PUSH_PROVIDER === 'own' ? null : new Date(now + ONESIGNAL_RETRY_MS).toISOString() })
    .lte('onesignal_check_at', new Date(now).toISOString()).select('token')
  if (error) return console.error('[push] could not read the phones leaving OneSignal:', error.message)
  if (PUSH_PROVIDER !== 'both') return

  const waiting = data.map((d: { token: string }) => d.token)
  const reasons: Record<string, number> = {}
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let token = waiting.shift(); token; token = waiting.shift()) {
      const reason = await switchOffInOneSignal(token)
      if (reason) reasons[reason] = (reasons[reason] ?? 0) + 1
      else await db.from('push_devices').update({ onesignal_check_at: null }).eq('token', token)
    }
  }))
  if (Object.keys(reasons).length) {
    await db.from('ops_events').insert({ source: 'send-push', level: 'error', event: 'onesignal_switch_off_failed', detail: { reasons } })
  }
}

Deno.serve(async (req: Request) => {
  if (!CRON_SECRET || req.headers.get('x-cron-secret') !== CRON_SECRET) {
    return new Response('Unauthorized', { status: 401 })
  }
  const [{ data, error }] = await Promise.all([db.rpc('claim_push_batch', { p_limit: GROUP_SIZE }), leaveOneSignal()])
  if (error) return json({ error: error.message }, 500)
  if (!data) return json({ nothing_due: true })

  const batch = data as Batch
  // Until we send everything ourselves, OneSignal still reaches these phones. Sending too would show it twice.
  if (PUSH_PROVIDER !== 'own') batch.devices = batch.devices.filter((device) => !device.old)
  const { sent, failed, dead, reasons } = await sendGroup(batch)
  const { error: finishError } = await db.rpc('finish_push_batch', {
    p_job: batch.id, p_sent: sent, p_failed: failed, p_dead: dead,
  })
  if (finishError) console.error('[push] could not save the result:', finishError.message)

  // Phones that are simply gone are normal. Anything else is worth an admin's attention.
  if (failed > dead.length) {
    await db.from('ops_events').insert({
      source: 'send-push', level: 'error', event: 'push_failed',
      detail: { job: batch.id, job_source: batch.source, sent, failed, gone: dead.length, reasons },
    })
  }
  return json({ job: batch.id, sent, failed, gone: dead.length })
})
