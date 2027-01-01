import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { pushProvider, sendPush } from '../_shared/pushQueue.ts'
import {
  lastBroadcast, readAnswer, toOneSignalAudience, toPayload, toStats,
  type Audience, type Message, type OneSignalMessage,
} from './campaign.ts'

// The notifications that admins write in the admin console (push_campaigns).
//   x-cron-secret               sends everything that is due; the database calls this (push_campaigns_kick)
//   a signed-in admin, { action }
//     'test'   sends the message in the request to the admin's own phones only
//     'reach'  about how many phones would get it
//     'stats'  fetches OneSignal's numbers for recent notifications
// Nothing in a request can send to other people: that takes admin_send_push_campaign.
// Deploy with --no-verify-jwt (the database call has no JWT; admins are checked below).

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
const ONESIGNAL_API_KEY = Deno.env.get('ONESIGNAL_API_KEY') ?? ''
const ONESIGNAL_APP_ID = Deno.env.get('ONESIGNAL_APP_ID') ?? ''
// 'onesignal' (default), 'both' or 'own': see _shared/pushQueue.ts
const PROVIDER = pushProvider(Deno.env.get('PUSH_PROVIDER'))

const MAX_PER_RUN = 10
const DAY = 86_400_000

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const db = createClient(SUPABASE_URL, readSecretKey() || LEGACY_SERVICE_ROLE)

const oneSignal = (path: string, body?: unknown) =>
  fetch(`https://api.onesignal.com/notifications${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Key ${ONESIGNAL_API_KEY}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })

async function send(source: string, message: Message, audience: Audience, id?: string) {
  const payload = toPayload(message)
  const { user_ids, ...filters } = audience
  try {
    const res = await sendPush({
      db, provider: PROVIDER, source, audience: user_ids ?? 'all', filters, id, payload,
      oneSignal: () => oneSignal('', {
        app_id: ONESIGNAL_APP_ID, ...toOneSignalAudience(audience), ...payload,
        ...(payload.big_picture ? { ios_attachments: { image: payload.big_picture } } : {}),
        ...(id ? { idempotency_key: id } : {}),
      }),
    })
    return readAnswer(res.status, await res.json().catch(() => null))
  } catch (e) {
    console.error(`[campaign] ${source}:`, e)
    return { result: 'retry' as const }
  }
}

async function sendDue() {
  let done = 0
  for (; done < MAX_PER_RUN; done++) {
    const { data, error } = await db.rpc('claim_push_campaign')
    if (error) return json({ error: error.message }, 500)
    if (!data) break
    const campaign = data as Message & Audience & { id: string }
    const { platform, languages, pro, user_ids } = campaign
    const answer = await send('campaign', campaign, { platform, languages, pro, user_ids }, campaign.id)
    // Left as 'sending': claim_push_campaign hands it out again after 5 minutes, and gives up after 3 tries.
    if (answer.result === 'retry') continue
    // Our own sender answers with the campaign's id, which OneSignal does not know.
    const { error: saveError } = await db.from('push_campaigns').update(answer.result === 'sent'
      ? { status: 'sent', sent_at: new Date().toISOString(), onesignal_id: answer.id === campaign.id ? null : answer.id }
      : { status: 'failed', error: answer.error }).eq('id', campaign.id)
    if (saveError) console.error('[campaign] could not save the result:', saveError.message)
    if (answer.result === 'failed') {
      await db.from('ops_events').insert({
        source: 'send-campaign-push', level: 'error', event: 'campaign_push_failed',
        detail: { campaign: campaign.id, error: answer.error },
      })
    }
  }
  return json({ handled: done })
}

async function reach(audience: Audience) {
  let own = 0
  if (PROVIDER !== 'onesignal') {
    const { data, error } = await db.rpc('count_push_devices', {
      p_platform: audience.platform, p_languages: audience.languages, p_pro: audience.pro, p_user_ids: audience.user_ids,
    })
    if (error) throw new Error(error.message)
    own = data as number
    if (PROVIDER === 'own') return { phones: own, basis: 'exact' }
  }
  if (audience.user_ids) return { phones: null, basis: 'people' }
  const res = await oneSignal(`?app_id=${ONESIGNAL_APP_ID}&limit=50`)
  if (!res.ok) throw new Error(`onesignal_${res.status}`)
  const { notifications } = await res.json() as { notifications?: OneSignalMessage[] }
  const phones = lastBroadcast(notifications ?? [], audience.platform)
  const narrowed = !!audience.languages || audience.pro !== null
  return { phones: phones === null ? null : phones + own, basis: narrowed ? 'at_most' : 'about' }
}

/** OneSignal keeps a message for 30 days. Its numbers mostly move on the first day. */
async function refreshStats() {
  const { data, error } = await db.from('push_campaigns').select('id, onesignal_id, sent_at, stats_at')
    .not('onesignal_id', 'is', null).gt('sent_at', new Date(Date.now() - 29 * DAY).toISOString())
    .order('sent_at', { ascending: false }).limit(50)
  if (error) throw new Error(error.message)
  const age = (iso: string | null) => (iso ? Date.now() - Date.parse(iso) : Infinity)
  const old = (data ?? []).filter((c) => age(c.stats_at) > (age(c.sent_at) < DAY ? 60_000 : DAY / 4)).slice(0, 10)
  const saved = await Promise.all(old.map(async (c) => {
    const res = await oneSignal(`/${c.onesignal_id}?app_id=${ONESIGNAL_APP_ID}`)
    if (!res.ok) return false
    const { error: saveError } = await db.from('push_campaigns')
      .update({ ...toStats(await res.json()), stats_at: new Date().toISOString() }).eq('id', c.id)
    return !saveError
  }))
  return { updated: saved.filter(Boolean).length }
}

/** The caller's id when they are an admin who passed two-factor sign-in, otherwise why not. */
async function admin(req: Request): Promise<{ id: string } | { error: string }> {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data } = await db.auth.getUser(token) // checks the token, so its contents can be trusted below
  if (!token || !data.user) return { error: 'not_allowed' }
  const { data: role } = await db.from('user_roles').select('role').eq('user_id', data.user.id).eq('role', 'admin').limit(1)
  if (!role?.length) return { error: 'not_allowed' }
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
  return claims.aal === 'aal2' ? { id: data.user.id } : { error: 'mfa_required' }
}

const texts = (value: unknown, max: number): value is Record<string, string> =>
  !!value && typeof value === 'object' && !Array.isArray(value) && !!(value as Record<string, string>).en
  && Object.values(value).every((text) => typeof text === 'string' && text.trim() !== '' && text.length <= max)
const link = (value: unknown, pattern: RegExp) => (typeof value === 'string' && pattern.test(value) ? value : null)
const list = (value: unknown) => (Array.isArray(value) && value.length ? value.map(String) : null)

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET) return await sendDue()

  const caller = await admin(req)
  if ('error' in caller) return json(caller, 403)
  const body = await req.json().catch(() => ({})) as Record<string, unknown>
  try {
    switch (body.action) {
      case 'test': {
        if (!texts(body.headings, 100) || !texts(body.contents, 500)) return json({ error: 'text_required' }, 400)
        const message = {
          headings: body.headings, contents: body.contents,
          image: link(body.image, /^https:\/\//), link: link(body.link, /^(https|myapp):\/\//),
        }
        const answer = await send('campaign_test', message, { platform: null, languages: null, pro: null, user_ids: [caller.id] })
        return answer.result === 'sent' ? json({ sent: true })
          : json({ error: answer.result === 'retry' ? 'busy' : 'no_phone', detail: 'error' in answer ? answer.error : undefined }, 502)
      }
      case 'reach':
        return json(await reach({
          platform: body.platform === 'ios' || body.platform === 'android' ? body.platform : null,
          languages: list(body.languages), pro: typeof body.pro === 'boolean' ? body.pro : null, user_ids: list(body.user_ids),
        }))
      case 'stats':
        return json(await refreshStats())
      default:
        return json({ error: 'unknown_action' }, 400)
    }
  } catch (e) {
    console.error('[campaign]', e)
    return json({ error: 'failed' }, 502)
  }
})
