/**
 * Google Maps link for a place: searches by name and address so Maps opens the real listing
 * (its own pin and Directions button), and uses the saved coordinates only to say where to
 * look. A bare coordinate link can land on the wrong spot when a saved pin is a little off.
 */
export function placeMapsUrl(p: { name: string; address?: string | null; lat: number; lng: number }): string {
    const query = encodeURIComponent(`${p.name} ${p.address || ''}`.trim())
    return `https://www.google.com/maps/search/?api=1&query=${query}&center=${p.lat},${p.lng}&zoom=16`
}
