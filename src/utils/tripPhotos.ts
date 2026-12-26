// Stock photos for the places we added ourselves. Unsplash License; shown from
// Unsplash's own image server with credit. Database places use their own photo.
export interface TripPhoto {
    src: string
    credit: string
    /** A general scene, not certainly this exact place. */
    illustrative?: boolean
}

const unsplash = (id: string) => `https://images.unsplash.com/${id}?w=800&h=500&fit=crop&q=80`

export const TRIP_PHOTOS: Record<string, TripPhoto> = {
    cks: { src: unsplash('photo-1707849702009-402677158701'), credit: 'Christie Chau' },
    npm: { src: unsplash('photo-1762529484143-9430545abda6'), credit: 'Maxim Klimashin' },
    ximending: { src: unsplash('photo-1713447171572-e5d2a049b7bf'), credit: 'Sirawit Mahanin' },
    taipei101: { src: unsplash('photo-1470004914212-05527e49370b'), credit: 'Thomas Tucker' },
    ningxia: { src: unsplash('photo-1535898331935-2d274aff0fbc'), credit: 'K X I T H V I S U A L S', illustrative: true },
}

/** Our stock photo for a curated place, else the place's own photo from the database. */
export function photoFor(place: { id: number | string; image?: string | null }): TripPhoto | null {
    return TRIP_PHOTOS[place.id] ?? (place.image ? { src: place.image, credit: '' } : null)
}
