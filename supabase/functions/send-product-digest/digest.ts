// Pure helpers for the daily product digest push. No Deno or network imports,
// so the unit tests (vitest) can import this file directly.

export interface QueueRow {
  id: number
  type: string // 'new_product' | 'update_product'
  barcode: string
  created_at: string
}

export interface ProductRow {
  barcode: string
  name: string | null
  photo_front_url: string | null
  approved: boolean | null
  is_archived: boolean | null
  is_rejected: boolean | null
}

export interface DigestPush {
  heading: string
  content: string
  url: string
  bigPicture?: string
}

export interface DigestPlan {
  push: DigestPush | null
  newCount: number
  updatedCount: number
  // Every queue row this run has dealt with (sent, folded into the push, or dropped).
  handledIds: number[]
}

const MAX_NAMES = 3
const MAX_NAME_CHARS = 40
const MAX_CONTENT = 300
const BARCODE_RE = /^[0-9A-Za-z_-]{1,40}$/

const isHttps = (u: unknown): u is string =>
  typeof u === 'string' && /^https:\/\/\S+$/.test(u) && u.length <= 1000

function cleanName(name: string | null): string {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim()
  return n.length > MAX_NAME_CHARS ? `${n.slice(0, MAX_NAME_CHARS - 1)}…` : n
}

/**
 * Turns the queued product events since the last digest into at most one push.
 * - A product that is no longer live (unapproved, archived, rejected, deleted) is dropped.
 * - A barcode both added and updated in the window counts once, as new.
 * - Days with only updates send nothing (updates alone aren't worth a push to everyone).
 */
export function planDigest(queue: QueueRow[], products: ProductRow[]): DigestPlan {
  const live = new Map<string, ProductRow>()
  for (const p of products) {
    if (p.approved === true && !p.is_archived && !p.is_rejected && BARCODE_RE.test(p.barcode)) {
      live.set(p.barcode, p)
    }
  }

  // Oldest first, so names appear in the order products were published.
  const sorted = [...queue].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id - b.id)
  const newBarcodes: string[] = []
  const updatedBarcodes: string[] = []
  for (const row of sorted) {
    if (!live.has(row.barcode)) continue
    if (row.type === 'new_product') {
      if (!newBarcodes.includes(row.barcode)) newBarcodes.push(row.barcode)
    } else if (!updatedBarcodes.includes(row.barcode)) {
      updatedBarcodes.push(row.barcode)
    }
  }
  const updatedOnly = updatedBarcodes.filter((b) => !newBarcodes.includes(b))
  const handledIds = queue.map((r) => r.id)

  if (newBarcodes.length === 0) {
    return { push: null, newCount: 0, updatedCount: updatedOnly.length, handledIds }
  }

  const first = live.get(newBarcodes[0])!
  const updatedNote = updatedOnly.length > 0
    ? ` · ${updatedOnly.length} updated`
    : ''

  if (newBarcodes.length === 1) {
    return {
      push: {
        heading: '🆕 New product today',
        content: `${cleanName(first.name) || 'A new product'} is now in Halal Formosa${updatedNote}`.slice(0, MAX_CONTENT),
        url: `myapp://item/${first.barcode}`,
        bigPicture: isHttps(first.photo_front_url) ? first.photo_front_url : undefined,
      },
      newCount: 1,
      updatedCount: updatedOnly.length,
      handledIds,
    }
  }

  const names = newBarcodes.slice(0, MAX_NAMES).map((b) => cleanName(live.get(b)!.name)).filter(Boolean)
  const rest = newBarcodes.length - names.length
  const list = rest > 0 ? `${names.join(', ')} and ${rest} more` : names.join(', ')
  return {
    push: {
      heading: `🆕 ${newBarcodes.length} new products today`,
      content: `${list}${updatedNote}`.slice(0, MAX_CONTENT),
      url: 'myapp://notifications',
    },
    newCount: newBarcodes.length,
    updatedCount: updatedOnly.length,
    handledIds,
  }
}
