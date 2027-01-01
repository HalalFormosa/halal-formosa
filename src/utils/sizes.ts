export interface SizeStock {
  size: string
  stock: number
}

/** A product's sizes, empty when it has none (or the database has no sizes column yet). */
export function productSizes(product: { sizes?: unknown } | null | undefined): SizeStock[] {
  const list = product?.sizes
  return Array.isArray(list) ? (list as SizeStock[]).filter(s => !!s?.size) : []
}

/** The seller's rows as they are saved: trimmed, blank and repeated names dropped, stock a whole number. */
export function cleanSizes(rows: { size: string; stock: number | string }[]): SizeStock[] {
  const out: SizeStock[] = []
  for (const row of rows) {
    const size = row.size.trim().slice(0, 20)
    if (!size || out.some(s => s.size === size)) continue
    out.push({ size, stock: Math.min(99999, Math.max(0, Math.floor(Number(row.stock) || 0))) })
  }
  return out.slice(0, 20)
}
