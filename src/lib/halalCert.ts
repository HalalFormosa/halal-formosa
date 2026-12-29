const CERT_PATH = '/storage/v1/object/public/location-image/halal/'

/**
 * The certificate a visitor may open: only for an approved "certified" place, and only a
 * file in our own certificate folder (owners can write this column directly).
 */
export function halalCertLink(
  status: string | null | undefined,
  url: string | null | undefined,
  supabaseUrl: string = import.meta.env.VITE_SUPABASE_URL as string
): string | null {
  if (status !== 'certified' || !url) return null
  try {
    const link = new URL(url)
    const own = link.origin === new URL(supabaseUrl).origin && link.pathname.startsWith(CERT_PATH)
    return own ? url : null
  } catch {
    return null
  }
}
