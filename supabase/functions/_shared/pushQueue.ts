// supabase/functions/_shared/pushQueue.ts
//
// The switch between OneSignal and our own sender, used by every function that pushes.
//   PUSH_PROVIDER unset or 'onesignal'  exactly the OneSignal request, nothing else
//   'both'                              OneSignal, plus our own queue (phones on the new app version)
//   'own'                               only our own queue (push_jobs, sent by send-push)
// No Deno globals and no URL imports here, so the unit tests can import this file from vitest.

export type PushProvider = 'onesignal' | 'both' | 'own'
export const pushProvider = (value: string | undefined): PushProvider =>
  value === 'both' || value === 'own' ? value : 'onesignal'

/** The parts of a OneSignal request body that say what the phone shows. */
export type PushPayload = {
  headings: Record<string, string>
  contents: Record<string, string>
  data?: Record<string, string>
  url?: string
  big_picture?: string
  collapse_id?: string
  send_after?: string
  ttl?: number
}

const DEFAULT_TTL = 259_200 // OneSignal's default: 3 days

export function toPushJob(source: string, audience: 'all' | string[], payload: PushPayload, nowMs: number) {
  const dueMs = payload.send_after ? Date.parse(payload.send_after) : nowMs
  return {
    source,
    user_ids: audience === 'all' ? null : audience,
    headings: payload.headings,
    contents: payload.contents,
    link: payload.data?.link ?? payload.url ?? null,
    image: payload.big_picture ?? null,
    collapse_id: payload.collapse_id ?? null,
    due_at: new Date(dueMs).toISOString(),
    expires_at: new Date(dueMs + (payload.ttl ?? DEFAULT_TTL) * 1000).toISOString(),
  }
}

/** Narrows "everyone" to a group. Needs the push_campaigns migration. */
export type PushFilters = { platform?: 'ios' | 'android' | null; languages?: string[] | null; pro?: boolean | null }

type Insert = { select(columns: string): { single(): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> } }
// deno-lint-ignore no-explicit-any
export type PushDb = { from(table: string): { insert(row: any): any }; rpc(name: string, args: any): any }

/** OneSignal answers 200 without an id when it has no phone for these people. */
const reachedNobody = async (res: Response) => res.ok && !(await res.clone().json().catch(() => null))?.id

async function ownPhones(db: PushDb, audience: 'all' | string[], filters: PushFilters = {}): Promise<number> {
  const { data, error } = await db.rpc('count_push_devices', {
    p_platform: filters.platform ?? null, p_languages: filters.languages ?? null, p_pro: filters.pro ?? null,
    p_user_ids: audience === 'all' ? null : audience,
  })
  if (error) console.error('[push] could not count our phones:', error.message)
  return data ?? 0
}

/**
 * Sends one push the way PUSH_PROVIDER says. Answers like OneSignal does ({ id } when accepted), so callers keep
 * one way of reading the result. With 'both' that is OneSignal's answer, unless only our own sender has their phones.
 */
export async function sendPush(options: {
  db: PushDb
  provider: PushProvider
  source: string
  audience: 'all' | string[]
  payload: PushPayload
  oneSignal: () => Promise<Response>
  filters?: PushFilters
  /** Sending the same id again does nothing, so a caller that is unsure whether it worked can simply repeat. */
  id?: string
}): Promise<Response> {
  const { db, provider, source, audience, payload, oneSignal, filters, id } = options
  if (provider === 'onesignal') return await oneSignal()

  const query = db.from('push_jobs').insert({
    ...toPushJob(source, audience, payload, Date.now()), ...filters, ...(id ? { id } : {}),
  }) as Insert
  const result = await query.select('id').single()
  const alreadyQueued = !!id && result.error?.code === '23505'
  const error = alreadyQueued ? null : result.error
  const data = alreadyQueued ? { id } : result.data
  if (error) console.error(`[push] could not queue (${source}):`, error.message)
  if (provider === 'both') {
    const res = await oneSignal()
    if (error || !(await reachedNobody(res)) || !(await ownPhones(db, audience, filters))) return res
  }
  return error
    ? new Response(JSON.stringify({ errors: ['could not queue the push'] }), { status: 500 })
    : new Response(JSON.stringify({ id: (data as { id: string }).id }), { status: 200 })
}
