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

export function placeMapsUrl(p: { name: string; address?: string | null; lat: number; lng: number }): string {
    const text = [p.name.trim(), districtOf(p.address)].filter(Boolean).join(' ')
    const query = encodeURIComponent(text)
    return `https://www.google.com/maps/search/${query}/@${p.lat},${p.lng},18z`
}
