import { Share } from '@capacitor/share'
import { eventPath } from '@/utils/eventLink'

/** Opens the share sheet with the event's name, time, venue and link. Resolves false if nothing was shared. */
export async function shareEvent(e: { id: string; title: string; starts_at: string; venue_text?: string | null }, locale: string): Promise<boolean> {
  const when = new Date(e.starts_at).toLocaleString(locale, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  const text = [e.title, when, e.venue_text, `🔗 https://app.halalformosa.com${eventPath(e)}`, '', 'Shared via Halal Formosa 🕌']
    .filter(line => line != null).join('\n')
  try {
    await Share.share({ title: e.title, text })
    return true
  } catch {
    return false // closed by the person, or the browser has no share sheet
  }
}
