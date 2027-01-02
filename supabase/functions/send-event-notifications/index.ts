import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { chunk, deliveryLogRows, planNotifications, USERS_PER_REQUEST, userFilters, type DeliveryLogRow, type NotificationRow } from './messages.ts'
import { pushProvider, sendPush } from '../_shared/pushQueue.ts'

// Event pushes: day-before and 2-hour reminders, cancellations, and new events from followed communities.
// pg_cron calls this every 15 minutes (see the event_notifications migrations). The database function
// claim_event_notifications() decides what is due and stamps it (at-most-once), so a retry never double-sends.
// Auth: `x-cron-secret` header == CRON_SECRET, OR a service-role bearer.
// `?dry_run=1` shows what would be sent (counts per kind, no personal data) and stamps nothing.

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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// The log is a record, not part of sending: if writing it fails the pushes have still gone out.
async function writeLog(supabase: ReturnType<typeof createClient>, rows: DeliveryLogRow[]) {
  for (const part of chunk(rows, 500)) {
    const { error } = await supabase.from('push_delivery_log').insert(part)
    if (error) console.error('[events] could not write the delivery log:', error.message)
  }
}

Deno.serve(async (req: Request) => {
  const secret = req.headers.get('x-cron-secret') ?? ''
  const auth = req.headers.get('authorization') ?? ''
  const authorized =
    (CRON_SECRET !== '' && secret === CRON_SECRET) ||
    (LEGACY_SERVICE_ROLE !== '' && auth === `Bearer ${LEGACY_SERVICE_ROLE}`)
  if (!authorized) return new Response('Unauthorized', { status: 401 })

  const dryRun = new URL(req.url).searchParams.get('dry_run') === '1'
  const supabase = createClient(SUPABASE_URL, SECRET_KEY || LEGACY_SERVICE_ROLE)

  const { data, error } = await supabase.rpc('claim_event_notifications', { p_dry: dryRun })
  if (error) return json({ error: error.message }, 500)
  const rows = (data ?? []) as NotificationRow[]
  const pushes = planNotifications(rows)

  if (dryRun) {
    const perKind: Record<string, number> = {}
    for (const r of rows) perKind[r.kind] = (perKind[r.kind] ?? 0) + 1
    return json({ dry_run: true, rows: rows.length, pushes: pushes.length, per_kind: perKind })
  }
  if (rows.length === 0) return json({ sent: 0, failed: 0, rows: 0 })
  if (PUSH_PROVIDER !== 'own' && (!ONESIGNAL_API_KEY || !ONESIGNAL_APP_ID)) {
    // The rows are already stamped; say so loudly instead of pretending they were sent.
    console.error('[events] OneSignal keys missing, dropped', rows.length, 'notifications')
    await writeLog(supabase, pushes.flatMap((p) => deliveryLogRows(p, p.userIds, { status: 'skipped', error: 'OneSignal keys not set' })))
    return json({ skipped: true, reason: 'ONESIGNAL keys not set', dropped_rows: rows.length })
  }

  let sent = 0
  let failed = 0
  const log: DeliveryLogRow[] = []
  for (const push of pushes) {
    for (const users of chunk(push.userIds, USERS_PER_REQUEST)) {
      try {
        const payload = {
          app_id: ONESIGNAL_APP_ID,
          filters: userFilters(users),
          headings: push.headings,
          contents: push.contents,
          data: { link: push.link },
        }
        const res = await sendPush({
          db: supabase, provider: PUSH_PROVIDER, source: `event_${push.kind}`, audience: users, payload,
          oneSignal: () => fetch('https://onesignal.com/api/v1/notifications', {
            method: 'POST',
            headers: { Authorization: `Basic ${ONESIGNAL_API_KEY}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          }),
        })
        if (res.ok) {
          sent += users.length
          const body = await res.json().catch(() => ({}))
          log.push(...deliveryLogRows(push, users, { status: 'sent', providerId: typeof body?.id === 'string' ? body.id : null }))
        } else {
          failed += users.length
          const text = await res.text()
          console.error(`[OneSignal] ${push.kind} push failed:`, text)
          log.push(...deliveryLogRows(push, users, { status: 'failed', error: `HTTP ${res.status}: ${text}` }))
        }
      } catch (e) {
        failed += users.length
        console.error(`[OneSignal] ${push.kind} push exception:`, e)
        log.push(...deliveryLogRows(push, users, { status: 'failed', error: String(e) }))
      }
    }
  }
  await writeLog(supabase, log)
  return json({ sent, failed, rows: rows.length, pushes: pushes.length })
})
