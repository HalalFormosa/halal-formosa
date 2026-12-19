// Named performance marks for the screens we benchmark (see
// scripts/bench-explore.mjs). Each name is marked once per page load, so a
// benchmark can read "when did X first happen" from
// performance.getEntriesByName(name). Costs nothing measurable and never throws.

const marked = new Set<string>()

export function markOnce(name: string): void {
  if (marked.has(name)) return
  marked.add(name)
  try {
    performance.mark(name)
  } catch {
    // performance API missing or blocked: benchmarks only, never break the app
  }
}
