import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { planDigest, type ProductRow, type QueueRow } from './digest.ts'
import { pushProvider, sendPush } from '../_shared/pushQueue.ts'

// Daily product digest: one push to everyone instead of one push per approved product.
// notify-event queues new_product / update_product broadcasts in product_push_queue,
// and pg_cron calls this function once a day (see the product_push_digest migration).
// Auth: `x-cron-secret` header == CRON_SECRET, OR a service-role bearer.
// `?dry_run=1` shows what would be sent without pushing or marking anything.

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
// notify-event reads ONESIGNAL_API_KEY; other functions use ONESIGNAL_REST_API_KEY. Accept either.
const ONESIGNAL_API_KEY = Deno.env.get('ONESIGNAL_API_KEY') || Deno.env.get('ONESIGNAL_REST_API_KEY') || ''
const ONESIGNAL_APP_ID = Deno.env.get('ONESIGNAL_APP_ID') ?? ''
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''
// 'onesignal' (default), 'both' or 'own': see _shared/pushQueue.ts
const PUSH_PROVIDER = pushProvider(Deno.env.get('PUSH_PROVIDER'))

const MAX_ROWS = 500

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

Deno.serve(async (req: Request) => {
  const secret = req.headers.get('x-cron-secret') ?? ''
  const auth = req.headers.get('authorization') ?? ''
  const internal = req.headers.get('x-internal-key') ?? ''
  const authorized =
    (CRON_SECRET !== '' && secret === CRON_SECRET) ||
    (SECRET_KEY !== '' && internal === SECRET_KEY) ||
    (LEGACY_SERVICE_ROLE !== '' && auth === `Bearer ${LEGACY_SERVICE_ROLE}`)
  if (!authorized) return new Response('Unauthorized', { status: 401 })

  const supabase = createClient(SUPABASE_URL, SECRET_KEY || LEGACY_SERVICE_ROLE)
  const dryRun = new URL(req.url).searchParams.get('dry_run') === '1'

  const { data: queue, error: queueError } = await supabase
    .from('product_push_queue')
    .select('id, type, barcode, created_at')
    .is('sent_at', null)
    .order('created_at', { ascending: true })
    .limit(MAX_ROWS)
  if (queueError) return json({ error: queueError.message }, 500)

  const rows = (queue ?? []) as QueueRow[]
  if (rows.length === 0) return json({ dry_run: dryRun, queued: 0, sent: false, reason: 'nothing_queued' })

  const barcodes = [...new Set(rows.map((r) => r.barcode))]
  const { data: products, error: productError } = await supabase
    .from('products')
    .select('barcode, name, photo_front_url, approved, is_archived, is_rejected')
    .in('barcode', barcodes)
  if (productError) return json({ error: productError.message }, 500)

  const plan = planDigest(rows, (products ?? []) as ProductRow[])

  if (dryRun) {
    return json({
      dry_run: true,
      queued: rows.length,
      new_count: plan.newCount,
      updated_count: plan.updatedCount,
      push: plan.push,
    })
  }

  let notificationId = ''
  if (plan.push) {
    if (PUSH_PROVIDER !== 'own' && (!ONESIGNAL_API_KEY || !ONESIGNAL_APP_ID)) {
      // Leave the queue untouched so tomorrow's run can send it once the keys are set.
      return json({ sent: false, reason: 'onesignal_not_configured', queued: rows.length }, 500)
    }
    const payload = {
      app_id: ONESIGNAL_APP_ID,
      included_segments: ['All'],
      headings: { en: plan.push.heading },
      contents: { en: plan.push.content },
      url: plan.push.url,
      big_picture: plan.push.bigPicture,
      ios_attachments: plan.push.bigPicture ? { image: plan.push.bigPicture } : undefined,
      // Expire after 12 hours: yesterday's digest shouldn't arrive tomorrow morning.
      ttl: 43_200,
    }
    const res = await sendPush({
      db: supabase, provider: PUSH_PROVIDER, source: 'product_digest', audience: 'all', payload,
      oneSignal: () => fetch('https://api.onesignal.com/notifications', {
        method: 'POST',
        headers: { Authorization: `Key ${ONESIGNAL_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    })
    const text = await res.text()
    try { notificationId = JSON.parse(text)?.id ?? '' } catch { /* not JSON */ }
    if (!res.ok || !notificationId) {
      await supabase.from('ops_events').insert({
        source: 'send-product-digest', level: 'error', event: 'digest_push_failed',
        detail: { status: res.status, response: text.slice(0, 300), queued: rows.length },
      })
      // Keep the rows queued; the next run retries them.
      return json({ sent: false, status: res.status }, 502)
    }
  }

  const { error: markError } = await supabase
    .from('product_push_queue')
    .update({ sent_at: new Date().toISOString(), notification_id: notificationId || null })
    .in('id', plan.handledIds)
  if (markError) {
    await supabase.from('ops_events').insert({
      source: 'send-product-digest', level: 'error', event: 'digest_mark_failed',
      detail: { error: markError.message, ids: plan.handledIds.length },
    })
  }

  await supabase.from('notifications_log').insert({
    type: 'product_digest',
    message: plan.push ? `${plan.push.heading}\n${plan.push.content}` : `No push: ${plan.updatedCount} updated only`,
    channels: plan.push ? ['onesignal'] : [],
    created_at: new Date().toISOString(),
  })

  return json({
    sent: !!plan.push,
    notification_id: notificationId || null,
    queued: rows.length,
    new_count: plan.newCount,
    updated_count: plan.updatedCount,
  })
})
