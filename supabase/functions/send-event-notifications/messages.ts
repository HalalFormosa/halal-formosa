// Pure planning for the event pushes: turns the rows claim_event_notifications() returned into OneSignal
// messages. No network and no clock access (now is passed in), so it can be unit tested.

export type NotificationKind = 'day' | '2h' | 'cancel' | 'new'

export interface NotificationRow {
  kind: NotificationKind
  event_id: string
  user_id: string
  title: string
  starts_at: string
  venue_text: string | null
  community_name: string
  community_slug: string
}

export type Localized = Record<'en' | 'id' | 'ms' | 'zh' | 'zh-Hant' | 'zh-Hans', string>

export interface PlannedPush {
  kind: NotificationKind
  userIds: string[]
  headings: Localized
  contents: Localized
  link: string
}

/** OneSignal accepts at most 200 filters per request; each user costs two (the user itself and an OR). */
export const USERS_PER_REQUEST = 80

const TZ = 'Asia/Taipei'

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
}

/** The same text in every language we ship pushes in; zh variants share one string. */
function all(en: string, id: string, ms: string, zh: string): Localized {
  return { en, id, ms, zh, 'zh-Hant': zh, 'zh-Hans': zh }
}

const clip = (s: string, n = 90) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

function eventPush(kind: NotificationKind, rows: NotificationRow[]): PlannedPush {
  const r = rows[0]
  const title = clip(r.title)
  const time = formatTime(r.starts_at)
  const day = formatDay(r.starts_at)
  const where = r.venue_text ? ` · ${clip(r.venue_text, 60)}` : ''
  const link = `myapp://event/${r.event_id}`
  const userIds = rows.map((x) => x.user_id)

  if (kind === 'day') {
    return {
      kind, userIds, link,
      headings: all(`Tomorrow: ${title}`, `Besok: ${title}`, `Esok: ${title}`, `明天：${title}`),
      contents: all(`${r.community_name} · ${time}${where}`, `${r.community_name} · ${time}${where}`, `${r.community_name} · ${time}${where}`, `${r.community_name} · ${time}${where}`),
    }
  }
  if (kind === '2h') {
    return {
      kind, userIds, link,
      headings: all(`Starting soon: ${title}`, `Segera dimulai: ${title}`, `Akan bermula: ${title}`, `即將開始：${title}`),
      contents: all(`Today at ${time}${where}`, `Hari ini pukul ${time}${where}`, `Hari ini pada ${time}${where}`, `今天 ${time}${where}`),
    }
  }
  if (kind === 'cancel') {
    return {
      kind, userIds, link,
      headings: all(`Cancelled: ${title}`, `Dibatalkan: ${title}`, `Dibatalkan: ${title}`, `已取消：${title}`),
      contents: all(`${r.community_name} cancelled the event on ${day}.`, `${r.community_name} membatalkan acara pada ${day}.`, `${r.community_name} membatalkan acara pada ${day}.`, `${r.community_name} 已取消 ${day} 的活動。`),
    }
  }
  return {
    kind, userIds, link,
    headings: all(`New event: ${title}`, `Acara baru: ${title}`, `Acara baharu: ${title}`, `新活動：${title}`),
    contents: all(`${r.community_name} · ${day}, ${time}${where}`, `${r.community_name} · ${day}, ${time}${where}`, `${r.community_name} · ${day}, ${time}${where}`, `${r.community_name} · ${day} ${time}${where}`),
  }
}

/**
 * Groups rows into pushes.
 *  - reminders and cancellations: one push per event, sent to all its users
 *  - new events: a user with ONE new event is batched with the others of that event; a user with several gets a
 *    single "N new events" push instead of several (notification fatigue)
 */
export function planNotifications(rows: NotificationRow[]): PlannedPush[] {
  const out: PlannedPush[] = []

  for (const kind of ['day', '2h', 'cancel'] as const) {
    const byEvent = new Map<string, NotificationRow[]>()
    for (const r of rows.filter((x) => x.kind === kind)) {
      byEvent.set(r.event_id, [...(byEvent.get(r.event_id) ?? []), r])
    }
    for (const group of byEvent.values()) out.push(eventPush(kind, group))
  }

  const newRows = rows.filter((x) => x.kind === 'new')
  const byUser = new Map<string, NotificationRow[]>()
  for (const r of newRows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r])

  const singles = new Map<string, NotificationRow[]>()
  for (const [userId, list] of byUser) {
    if (list.length === 1) {
      singles.set(list[0].event_id, [...(singles.get(list[0].event_id) ?? []), list[0]])
    } else {
      const n = list.length
      out.push({
        kind: 'new', userIds: [userId], link: 'myapp://events',
        headings: all(`${n} new events`, `${n} acara baru`, `${n} acara baharu`, `${n} 個新活動`),
        contents: all('From communities you follow. Tap to see them.', 'Dari komunitas yang Anda ikuti. Ketuk untuk melihat.', 'Daripada komuniti yang anda ikuti. Ketik untuk lihat.', '來自你追蹤的社群，點擊查看。'),
      })
    }
  }
  for (const group of singles.values()) out.push(eventPush('new', group))

  return out
}

/** OneSignal filter list for a batch of users: [{tag user_id = a}, {operator OR}, {tag user_id = b}, ...]. */
export function userFilters(userIds: string[]): Array<Record<string, string>> {
  const filters: Array<Record<string, string>> = []
  userIds.forEach((id, i) => {
    if (i > 0) filters.push({ operator: 'OR' })
    filters.push({ field: 'tag', key: 'user_id', relation: '=', value: id })
  })
  return filters
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size))
  return out
}

export interface DeliveryLogRow {
  source: 'event'
  kind: NotificationKind
  event_id: string | null
  user_id: string
  status: 'sent' | 'failed' | 'skipped'
  provider_id: string | null
  error: string | null
}

/** One log row per person for a push request: who, what kind, which event, and whether OneSignal took it. */
export function deliveryLogRows(
  push: Pick<PlannedPush, 'kind' | 'link'>,
  userIds: string[],
  result: { status: DeliveryLogRow['status']; providerId?: string | null; error?: string | null },
): DeliveryLogRow[] {
  const eventId = /^myapp:\/\/event\/([0-9a-f-]{36})$/i.exec(push.link)?.[1] ?? null
  return userIds.map((user_id) => ({
    source: 'event' as const,
    kind: push.kind,
    event_id: eventId,
    user_id,
    status: result.status,
    provider_id: result.providerId ?? null,
    error: result.error ? result.error.slice(0, 300) : null,
  }))
}
