/**
 * Google Maps link for a place: searches the place NAME around the saved coordinate. Maps itself
 * opens the listing directly when only one match is found there (its own pin and Directions
 * button), and shows the closest matches first otherwise. A bare coordinate link can land on the
 * wrong spot when a saved pin is a little off, and a long address can miss when it is written
 * differently from Maps, so the name plus the location bias is used.
 */
export function placeMapsUrl(p: { name: string; address?: string | null; lat: number; lng: number }): string {
    const query = encodeURIComponent(p.name.trim())
    return `https://www.google.com/maps/search/${query}/@${p.lat},${p.lng},18z`
}
