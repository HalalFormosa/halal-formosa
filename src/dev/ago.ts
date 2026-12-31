// PREVIEW ONLY: "Posted 5 months ago" / "Updated 10 minutes ago" under each learn item.
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60],
]
// A fix made within a day of posting is still the same post.
const UPDATE_AFTER_MS = 24 * 60 * 60 * 1000

export function postedAgo(created: string, updated: string | undefined, locale: 'en' | 'id' = 'en'): string {
  const posted = Date.parse(created)
  if (!posted) return ''
  const changed = Date.parse(updated ?? '')
  const isUpdate = changed - posted > UPDATE_AFTER_MS
  const seconds = Math.max(0, (Date.now() - (isUpdate ? changed : posted)) / 1000)
  const [unit, size] = STEPS.find(([, s]) => seconds >= s) ?? ['minute', 60]
  const time = new Intl.RelativeTimeFormat(locale).format(-Math.max(1, Math.floor(seconds / size)), unit)
  const verb = locale === 'id' ? (isUpdate ? 'Diperbarui' : 'Diposting') : isUpdate ? 'Updated' : 'Posted'
  return `${verb} ${time}`
}
