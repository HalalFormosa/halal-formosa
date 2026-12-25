import { onScopeDispose, ref } from 'vue'

/** The first card's photo arriving within this time means the connection has room for all of them. */
export const FAST_PHOTO_MS = 700
/**
 * Safety net for a map that never finishes. Keep it well above a slow map's drawing time: with
 * 8 s, slow 4G released every photo while the map was still loading, and it took 25 s, not 15.
 */
export const MAX_WAIT_MS = 20000

/**
 * Lets the Explore map load before the photos of the cards under it.
 *
 * On a slow connection a handful of card photos (up to 400 KB each) shared the
 * line with the map's own files, and the map took several seconds longer to
 * draw. The first card's photo always loads at once and doubles as a speed
 * test: if it arrives quickly (or was already on the phone), every photo loads
 * as usual; if not, the others wait until the map is drawn.
 *
 * Leave a held photo's <img> out (v-if) instead of giving it a blank src: changing the src of an
 * image that has loaded skips loading="lazy", and all 25 cards' photos download at once.
 */
export function useMapFirstPhotos() {
    /** True once every card may load its photo. */
    const photosReady = ref(false)
    let startedAt: number | null = null

    const releasePhotos = () => {
        photosReady.value = true
        clearTimeout(timer)
    }
    const timer = setTimeout(releasePhotos, MAX_WAIT_MS)
    onScopeDispose(() => clearTimeout(timer))

    /** Source for the first card's photo. */
    const leadPhoto = (src: string): string => {
        startedAt ??= performance.now()
        return src
    }
    const onLeadPhotoLoad = () => {
        if (startedAt != null && performance.now() - startedAt <= FAST_PHOTO_MS) releasePhotos()
    }

    return { photosReady, releasePhotos, leadPhoto, onLeadPhotoLoad }
}
