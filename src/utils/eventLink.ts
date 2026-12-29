// Readable event links: /event/friday-halaqah-d99631f8. The page is found by the 8 characters at the
// end (the start of the event id); the words are only for people, so renaming an event breaks nothing.

/** Keep off until most people have an app version that can open slug links (older ones only take a full id). */
export const EVENT_SLUG_LINKS = false

const FULL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SHORT_ID = /(?:^|-)([0-9a-f]{8})$/i

export function eventSlug(title: string, id: string): string {
  const words = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-+|-+$/g, '')
  return [words, id.slice(0, 8)].filter(Boolean).join('-')
}

export function eventPath(event: { id: string; title: string }, slugLinks = EVENT_SLUG_LINKS): string {
  return `/event/${slugLinks ? eventSlug(event.title, event.id) : event.id}`
}

/** What a /event/:id address points at: a full id, the start of one, or nothing usable. */
export function parseEventRef(param: string): { id: string } | { prefix: string } | null {
  if (FULL_ID.test(param)) return { id: param }
  const short = SHORT_ID.exec(param)
  return short ? { prefix: short[1].toLowerCase() } : null
}

const known = new Map<string, string>()

/** Run by the router before an event page opens, so the pages only ever work with full ids. */
export async function rememberEventId(param: string, find: (prefix: string) => Promise<string | null>): Promise<void> {
  const ref = parseEventRef(param)
  if (!ref || !('prefix' in ref) || known.has(param)) return
  try {
    const id = await find(ref.prefix)
    if (id) known.set(param, id)
  } catch {
    // offline or blocked: the page shows "not found" and a later visit tries again
  }
}

export const resolvedEventId = (param: string): string => known.get(param) ?? param
