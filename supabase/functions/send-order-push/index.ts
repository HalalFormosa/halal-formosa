import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { planChatPush, planOrderPush, planRejectionPush, type NotificationRow, type OrderPush } from './message.ts'
import { planStoreDiscord, type StoreContext } from './discord.ts'
import { pushProvider, sendPush } from '../_shared/pushQueue.ts'

// Marketplace order pushes and product rejections. A database trigger (see the order_push migration) calls this with the id of a
// new in-app notification. The recipient, text and link all come from that database row, never from the
// caller, so a request can only ever wake the one person the notification was written for.
// Auth: `x-cron-secret` header == CRON_SECRET, OR the secret key, OR a service-role bearer.
// `?dry_run=1` shows what would be sent without pushing.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const LEGACY_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
function readSecretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
    if (typeof key === 'string' && key !== '') return key
  } catch { /* fall through to the legacy key */ }
  return ''
}
const SECRET_KEY = readSecretKey()
const ONESIGNAL_API_KEY = Deno.env.get('ONESIGNAL_API_KEY') || Deno.env.get('ONESIGNAL_REST_API_KEY') || ''
const ONESIGNAL_APP_ID = Deno.env.get('ONESIGNAL_APP_ID') ?? ''
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''
// 'onesignal' (default), 'both' or 'own': see _shared/pushQueue.ts
const PUSH_PROVIDER = pushProvider(Deno.env.get('PUSH_PROVIDER'))
// A store channel if one is set, otherwise the team's default channel.
const DISCORD_WEBHOOK_URL = Deno.env.get('DISCORD_WEBHOOK_URL_STORE') || Deno.env.get('DISCORD_WEBHOOK_URL') || ''

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function storeContext(
  supabase: ReturnType<typeof createClient>,
  row: { related_table?: string | null; related_id?: string | null },
): Promise<StoreContext> {
  if (row.related_table !== 'store_orders' || !row.related_id) return {}
  const { data } = await supabase
    .from('store_orders')
    .select('id, total_amount, merchant_stores(name)')
    .eq('id', row.related_id)
    .maybeSingle()
  const order = data as { id: string; total_amount: number; merchant_stores?: { name?: string } | null } | null
  if (!order) return {}
  return { orderId: order.id, total: Number(order.total_amount), storeName: order.merchant_stores?.name }
}

Deno.serve(async (req: Request) => {
  const secret = req.headers.get('x-cron-secret') ?? ''
  const auth = req.headers.get('authorization') ?? ''
  const internal = req.headers.get('x-internal-key') ?? ''
  const authorized =
    (CRON_SECRET !== '' && secret === CRON_SECRET) ||
    (SECRET_KEY !== '' && internal === SECRET_KEY) ||
    (LEGACY_SERVICE_ROLE !== '' && auth === `Bearer ${LEGACY_SERVICE_ROLE}`)
  if (!authorized) return new Response('Unauthorized', { status: 401 })

  let notificationId = ''
  let messageId = ''
  try {
    const body = await req.json()
    notificationId = typeof body?.notification_id === 'string' ? body.notification_id : ''
    messageId = typeof body?.message_id === 'string' ? body.message_id : ''
  } catch { /* handled below */ }
  const supabase = createClient(SUPABASE_URL, SECRET_KEY || LEGACY_SERVICE_ROLE)
  const dryRun = new URL(req.url).searchParams.get('dry_run') === '1'
  if (/^[0-9a-f-]{36}$/i.test(messageId)) return await chatPush(supabase, messageId, dryRun)
  if (!/^[0-9a-f-]{36}$/i.test(notificationId)) return json({ error: 'bad_notification_id' }, 400)

  const { data: row, error } = await supabase
    .from('notifications')
    .select('id, user_id, type, title, body, action_path, created_at, related_table, related_id')
    .eq('id', notificationId)
    .maybeSingle()
  if (error) return json({ error: error.message }, 500)
  if (!row) return json({ sent: false, reason: 'not_found' })

  // Team notice on Discord for every store activity. A failure here never blocks the push.
  const discordText = planStoreDiscord(row as NotificationRow, await storeContext(supabase, row), Date.now())
  if (discordText && !dryRun && DISCORD_WEBHOOK_URL) {
    try {
      const posted = await fetch(DISCORD_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Halal Formosa Bot', content: discordText, allowed_mentions: { parse: [] } }),
      })
      if (!posted.ok) console.error('discord post failed', posted.status)
    } catch (e) {
      console.error('discord post failed', String(e).slice(0, 200))
    }
  }

  const plan = planOrderPush(row as NotificationRow, Date.now()) ?? planRejectionPush(row as NotificationRow, Date.now())
  if (!plan) return json({ sent: false, reason: 'not_pushable', discord: !!discordText })
  if (dryRun) return json({ dry_run: true, discord: discordText, plan: { ...plan, userId: '(hidden)' } })

  return await send(supabase, plan, row.type)
})

/** A chat message somebody wrote: who gets it and what it says both come from the database. */
async function chatPush(supabase: ReturnType<typeof createClient>, messageId: string, dryRun: boolean) {
  const { data: m, error } = await supabase
    .from('store_chat_messages')
    .select('id, conversation_id, sender_id, message, image_url, kind, created_at, store_chat_conversations(buyer_id, store_user_id, merchant_stores(name))')
    .eq('id', messageId)
    .maybeSingle()
  if (error) return json({ error: error.message }, 500)
  const conv = (m as any)?.store_chat_conversations
  if (!m || !conv) return json({ sent: false, reason: 'not_found' })

  // The buyer sees the store's name; the seller sees the buyer's.
  let name: string | null = conv.merchant_stores?.name ?? null
  if ((m as any).sender_id === conv.buyer_id) {
    const { data: profile } = await supabase.from('user_profiles').select('display_name').eq('id', conv.buyer_id).maybeSingle()
    name = (profile as any)?.display_name ?? null
  }
  const plan = planChatPush(m as any, conv, name, Date.now())
  if (!plan) return json({ sent: false, reason: 'not_pushable' })
  if (dryRun) return json({ dry_run: true, plan: { ...plan, userId: '(hidden)' } })
  // One notification per chat on the lock screen: a newer message replaces the older one.
  return await send(supabase, plan, 'store_chat_message', `chat_${(m as any).conversation_id}`)
}

async function send(supabase: ReturnType<typeof createClient>, plan: OrderPush, type: string, collapseId?: string) {
  if (PUSH_PROVIDER !== 'own' && (!ONESIGNAL_API_KEY || !ONESIGNAL_APP_ID)) {
    return json({ sent: false, reason: 'onesignal_not_configured' }, 500)
  }

  const payload = {
    app_id: ONESIGNAL_APP_ID,
    // OneSignal.login(user.id) in the app sets external_id, so this reaches only that person's devices.
    include_aliases: { external_id: [plan.userId] },
    target_channel: 'push',
    headings: plan.headings,
    contents: plan.contents,
    data: { link: plan.link },
    url: plan.link,
    priority: 10,
    ttl: plan.ttl,
    ...(plan.sendAfter ? { send_after: plan.sendAfter } : {}),
    ...(collapseId ? { collapse_id: collapseId } : {}),
  }
  const res = await sendPush({
    db: supabase, provider: PUSH_PROVIDER, source: type, audience: [plan.userId], payload,
    oneSignal: () => fetch('https://api.onesignal.com/notifications', {
      method: 'POST',
      headers: { Authorization: `Key ${ONESIGNAL_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  })
  const text = await res.text()
  let osId = ''
  try { osId = JSON.parse(text)?.id ?? '' } catch { /* not JSON */ }
  // OneSignal answers 200 with an empty id when no device matched.
  const sent = res.ok && !!osId
  await supabase.from('ops_events').insert({
    source: 'send-order-push',
    level: sent ? 'info' : 'warn',
    event: sent ? 'order_push_sent' : 'order_push_not_delivered',
    detail: { type, status: res.status, onesignal_id: osId || null, response: sent ? undefined : text.slice(0, 300) },
  })
  return json({ sent, status: res.status, notification_id: osId || null }, sent ? 200 : 202)
}
