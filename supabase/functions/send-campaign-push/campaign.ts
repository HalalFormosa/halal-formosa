// The parts of send-campaign-push that need no network, so the unit tests can import them
// (tests/unit/lib/campaignPush.spec.ts).

export type Texts = Record<string, string>
export type Audience = {
  platform: 'ios' | 'android' | null
  languages: string[] | null
  pro: boolean | null
  user_ids: string[] | null
}
export type Message = { headings: Texts; contents: Texts; image: string | null; link: string | null }

/** What the phone shows, in the words both OneSignal and our own sender use. */
export function toPayload(message: Message) {
  const { image, link } = message
  return {
    headings: message.headings,
    contents: message.contents,
    ...(link ? { url: link } : {}),
    // The app opens `link`. A web page has only `url`, so the phone opens it in the browser.
    ...(link?.startsWith('myapp://') ? { data: { link } } : {}),
    ...(image ? { big_picture: image } : {}),
  }
}

type Filter = { field: string; relation: string; value?: string; key?: string } | { operator: 'OR' }

/** Who gets it, in OneSignal's words. Signed-out phones have no pro_subscriber tag and count as not Pro. */
export function toOneSignalAudience(a: Audience): Record<string, unknown> {
  if (a.user_ids) return { include_aliases: { external_id: a.user_ids }, target_channel: 'push' }
  const language: Filter[] = a.languages ? [{ field: 'language', relation: 'in_array', value: a.languages.join(',') }] : []
  const pro = (value: string): Filter => ({ field: 'tag', key: 'pro_subscriber', relation: '=', value })
  // "Not Pro" is two groups joined by OR, and OneSignal reads the language filter per group.
  const filters: Filter[] = a.pro === null ? language
    : a.pro ? [...language, pro('true')]
    : [...language, pro('false'), { operator: 'OR' }, ...language, { field: 'tag', key: 'pro_subscriber', relation: 'not_exists' }]
  return {
    ...(filters.length ? { filters } : { included_segments: ['All'] }),
    // Naming one platform switches the others off.
    ...(a.platform === 'ios' ? { isIos: true } : a.platform === 'android' ? { isAndroid: true } : {}),
  }
}

export type OneSignalMessage = {
  successful?: number | null; failed?: number | null; errored?: number | null; converted?: number | null
  isIos?: boolean | null; isAndroid?: boolean | null
  filters?: unknown[] | null; include_aliases?: unknown; include_external_user_ids?: unknown[] | null
  include_player_ids?: unknown[] | null
  platform_delivery_stats?: Record<string, { successful?: number | null } | undefined> | null
}

const empty = (list: unknown[] | null | undefined) => !list?.length

/** How many phones the newest message to everyone reached. OneSignal cannot count phones before sending. */
export function lastBroadcast(messages: OneSignalMessage[], platform: Audience['platform']): number | null {
  const last = messages.find((m) => m.isIos && m.isAndroid && (m.successful ?? 0) > 0 && !m.include_aliases
    && empty(m.filters) && empty(m.include_external_user_ids) && empty(m.include_player_ids))
  if (!last) return null
  return (platform ? last.platform_delivery_stats?.[platform]?.successful : last.successful) ?? null
}

export const toStats = (m: OneSignalMessage) => ({
  sent: m.successful ?? 0,
  failed: (m.failed ?? 0) + (m.errored ?? 0),
  opened: m.converted ?? 0,
})

/**
 * What an answer to a send means. `retry`: OneSignal was busy or unreachable, so the same message may be sent again
 * (it carries the same id, so nobody gets it twice).
 */
export function readAnswer(status: number, body: { id?: unknown; errors?: unknown } | null):
  { result: 'sent'; id: string } | { result: 'failed'; error: string } | { result: 'retry' } {
  if (status === 429 || status >= 500) return { result: 'retry' }
  if (status < 300 && typeof body?.id === 'string' && body.id) return { result: 'sent', id: body.id }
  if (status < 300) return { result: 'failed', error: 'No phone matched, so nothing was sent.' }
  return { result: 'failed', error: `Refused (${status}): ${JSON.stringify(body?.errors ?? '')}`.slice(0, 300) }
}
