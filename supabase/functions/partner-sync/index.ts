import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { planSync, type Link, type TheirRecord } from './plan.ts'

// Daily check of IslamTaiwan's open/closed status for places we have confirmed are the same.
// A closure hides our place and records the IslamTaiwan account as the one who updated it.
// Auth: `x-cron-secret` header == CRON_SECRET, OR a server-key bearer.
// Writes only when partner_sources.enabled is true AND the body is not { "dry_run": true }.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const LEGACY_SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
function readSecretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default
    if (typeof key === 'string' && key !== '') return key
  } catch { /* fall through to the legacy key */ }
  return ''
}
const SERVER_KEY = readSecretKey() || LEGACY_SERVICE_ROLE
const CRON_SECRET = Deno.env.get('CRON_SECRET') ?? ''
const PARTNER = 'islamtaiwan'
const API = 'https://islam-taiwan.herokuapp.com/graphql'
const QUERY = '{ restaurants(limit:-1){ id business_status } prayerSpots(limit:-1){ id } }'

const db = createClient(SUPABASE_URL, SERVER_KEY)

async function opsLog(level: 'info' | 'warn' | 'error', event: string, detail: unknown) {
  try { await db.from('ops_events').insert({ source: 'partner-sync', level, event, detail }) } catch { /* never break the job */ }
}

async function fetchTheirs(): Promise<TheirRecord[]> {
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: QUERY }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) throw new Error(`partner API ${res.status}`)
  const { data, errors } = await res.json()
  if (errors || !data?.restaurants || !data?.prayerSpots) throw new Error('partner API returned an error')
  return [
    ...data.restaurants.map((r: any) => ({ kind: 'restaurants', id: String(r.id), status: r.business_status ?? null })),
    // Prayer spots carry no status: they can only go missing.
    ...data.prayerSpots.map((r: any) => ({ kind: 'prayerSpots', id: String(r.id), status: null })),
  ]
}

Deno.serve(async (req) => {
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const allowed = (CRON_SECRET && req.headers.get('x-cron-secret') === CRON_SECRET) || (SERVER_KEY && bearer === SERVER_KEY)
  if (!allowed) return new Response('Unauthorized', { status: 401 })

  try {
    const body = await req.json().catch(() => ({}))
    const { data: source, error: sourceError } = await db.from('partner_sources').select('*').eq('partner', PARTNER).single()
    if (sourceError) throw sourceError
    const dryRun = body.dry_run === true || !source.enabled || !source.account_id

    const { data: links, error: linksError } = await db.from('partner_links')
      .select('kind, their_id, location_id, their_status, closed_by_sync')
      .eq('partner', PARTNER).eq('state', 'linked').limit(5000)
    if (linksError) throw linksError

    const records = await fetchTheirs()
    const { abort, actions } = planSync(records, (links ?? []) as Link[], source.last_count)
    if (abort) {
      await opsLog('warn', 'sync_aborted', { reason: abort })
      return Response.json({ ok: false, aborted: abort, actions })
    }

    if (!dryRun) {
      for (const { type, link, status } of actions) {
        let changedPlace = false
        if (type === 'close' || type === 'reopen') {
          const close = type === 'close'
          // Only touch a place that is in the opposite state, so a manual archive is never undone.
          const { data: changed, error } = await db.from('locations')
            .update({ is_archived: close, updated_by: source.account_id, updated_at: new Date().toISOString() })
            .eq('id', link.location_id).eq('is_archived', !close)
            .select('id')
          if (error) throw error
          changedPlace = !!changed?.length
        }
        const { error } = await db.from('partner_links')
          .update({
            their_status: status,
            ...(changedPlace ? { closed_by_sync: type === 'close' } : {}),
          })
          .eq('partner', PARTNER).eq('kind', link.kind).eq('their_id', link.their_id)
        if (error) throw error
      }
      await db.from('partner_sources').update({ last_count: records.length, last_run_at: new Date().toISOString() }).eq('partner', PARTNER)
    }

    if (actions.length) await opsLog(dryRun ? 'info' : 'warn', dryRun ? 'sync_dry_run' : 'sync_applied', { actions })
    return Response.json({ ok: true, dry_run: dryRun, checked: records.length, links: links?.length ?? 0, actions })
  } catch (err) {
    await opsLog('error', 'sync_failed', { message: String(err) })
    return new Response('Sync failed', { status: 500 })
  }
})
