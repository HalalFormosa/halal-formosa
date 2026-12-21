/**
 * Google Maps link for a place: searches the place NAME plus its DISTRICT around the saved
 * coordinate. Chains have several branches in one city, so the name alone often gives Google a
 * list; the district narrows it to the right branch, and Maps opens the listing directly when
 * only one match is left. The whole street address is left out on purpose: written differently
 * from Maps, it makes the search miss.
 */

/** "Xinyi District" or "信義區" out of a Taiwan address, when it has one. */
export function districtOf(address?: string | null): string {
    if (!address) return ''
    const en = address.match(/([A-Z][A-Za-z'-]+(?: [A-Z][A-Za-z'-]+)?) (?:District|Dist\.|Township|Town)\b/)
    if (en) return en[0].replace('Dist.', 'District')
    const zh = address.replace(/^.*?[市縣]/, '').match(/[一-鿿]{1,3}[區鄉鎮]/)
    return zh ? zh[0] : ''
}

/** Only real Google Maps links are trusted (the field is typed by hand). */
export function isGoogleMapsUrl(u?: string | null): u is string {
    return !!u && /^https:\/\/((www\.)?google\.(com(\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})\/maps|maps\.google\.(com(\.[a-z]{2})?|co\.[a-z]{2}|[a-z]{2})\/|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(u.trim())
}

export function placeMapsUrl(p: { name: string; address?: string | null; lat: number; lng: number; google_maps_url?: string | null }): string {
    if (isGoogleMapsUrl(p.google_maps_url)) return p.google_maps_url.trim()
    const text = [p.name.trim(), districtOf(p.address)].filter(Boolean).join(' ')
    const query = encodeURIComponent(text)
    return `https://www.google.com/maps/search/${query}/@${p.lat},${p.lng},18z`
}

/**
 * Maps link for an event venue. Saved coordinates win; events made without the map picker (the admin tool, for example)
 * only have the venue text, so that is searched instead. No coordinates and no text: no link.
 */
export function venueMapsUrl(v: { lat?: number | null; lng?: number | null; venue_text?: string | null }): string {
    if (v.lat != null && v.lng != null) return `https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}`
    const text = v.venue_text?.trim()
    return text ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(text)}` : ''
}
