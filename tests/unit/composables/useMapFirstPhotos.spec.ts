import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { FAST_PHOTO_MS, MAX_WAIT_MS, useMapFirstPhotos } from '@/composables/useMapFirstPhotos'

const URL_A = 'https://example.com/a.jpg'

describe('useMapFirstPhotos', () => {
    let scope: EffectScope
    let photos: ReturnType<typeof useMapFirstPhotos>

    beforeEach(() => {
        vi.useFakeTimers()
        scope = effectScope()
        photos = scope.run(() => useMapFirstPhotos())!
    })
    afterEach(() => {
        scope.stop()
        vi.useRealTimers()
    })

    it('loads the first photo at once and holds the others', () => {
        expect(photos.leadPhoto(URL_A)).toBe(URL_A)
        expect(photos.photosReady.value).toBe(false)
    })

    it('loads every photo when the first one arrives quickly', () => {
        photos.leadPhoto(URL_A)
        vi.advanceTimersByTime(FAST_PHOTO_MS - 100)
        photos.onLeadPhotoLoad()
        expect(photos.photosReady.value).toBe(true)
    })

    it('waits for the map when the first photo is slow', () => {
        photos.leadPhoto(URL_A)
        vi.advanceTimersByTime(FAST_PHOTO_MS + 100)
        photos.onLeadPhotoLoad()
        expect(photos.photosReady.value).toBe(false)
        photos.releasePhotos() // the map is drawn
        expect(photos.photosReady.value).toBe(true)
    })

    it('stops waiting if the map never finishes', () => {
        photos.leadPhoto(URL_A)
        vi.advanceTimersByTime(MAX_WAIT_MS)
        expect(photos.photosReady.value).toBe(true)
    })
})
