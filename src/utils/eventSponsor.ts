/** A date string like 2026-12-07 is a Monday (the server requires a Home sponsor week to start on one). */
export function isMonday(d: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).getUTCDay() === 1
}

/** Empty is fine (optional); anything else must be a plain http(s) link, as the server also requires. */
export function isHttpUrl(u: string): boolean {
  return u === '' || /^https?:\/\/\S+$/i.test(u)
}
