// Decides what a partner sync may change. Pure: no network, no database, so it can be tested.
// Only places a person has confirmed (partner_links.state = 'linked') are ever changed, and only
// for closing or reopening. Names, addresses and halal status are never overwritten.

export type TheirRecord = { kind: string; id: string; status: string | null }

export type Link = {
  kind: string
  their_id: string
  location_id: number
  their_status: string | null
  /** True only when this sync hid the place, so that it alone may bring it back. */
  closed_by_sync: boolean
}

export type Action =
  | { type: 'close' | 'reopen' | 'flag_temporary' | 'flag_missing' | 'flag_conflict'; link: Link; status: string | null }

export const MAX_CLOSURES_PER_RUN = 10
/** A fetch this much smaller than the last one is treated as a broken feed. */
export const MIN_FETCH_RATIO = 0.8

const CLOSED = 'permanently_closed'

export function planSync(records: TheirRecord[], links: Link[], lastCount: number | null) {
  if (!records.length || (lastCount && records.length < lastCount * MIN_FETCH_RATIO)) {
    return { abort: `feed returned ${records.length} records, last run had ${lastCount}`, actions: [] as Action[] }
  }
  const byKey = new Map(records.map((r) => [`${r.kind}:${r.id}`, r]))
  const actions: Action[] = []

  for (const link of links) {
    const theirs = byKey.get(`${link.kind}:${link.their_id}`)
    if (!theirs) {
      actions.push({ type: 'flag_missing', link, status: null })
    } else if (theirs.status === CLOSED) {
      // Already handled: closed by us, or seen closed on an earlier run.
      if (link.closed_by_sync || link.their_status === CLOSED) continue
      // Another of their records for the same place is still open: a person decides.
      const otherOpen = links.some(
        (o) => o !== link && o.location_id === link.location_id && byKey.get(`${o.kind}:${o.their_id}`)?.status !== CLOSED,
      )
      actions.push({ type: otherOpen ? 'flag_conflict' : 'close', link, status: theirs.status })
    } else if (link.closed_by_sync && theirs.status === 'operational') {
      actions.push({ type: 'reopen', link, status: theirs.status })
    } else if (theirs.status === 'temporarily_closed' && link.their_status !== 'temporarily_closed') {
      actions.push({ type: 'flag_temporary', link, status: theirs.status })
    }
  }

  const closures = actions.filter((a) => a.type === 'close').length
  if (closures > MAX_CLOSURES_PER_RUN) {
    return { abort: `${closures} closures in one run, limit is ${MAX_CLOSURES_PER_RUN}`, actions }
  }
  return { abort: null, actions }
}
