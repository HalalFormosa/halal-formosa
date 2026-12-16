import type { IngredientHighlight } from '@/types/Ingredient'
import { LiveText } from '@/plugins/liveText'
import { isLiveVerdictSupported } from '@/utils/liveScanPlatform'
import { createLiveMatcher } from '@/utils/liveVerdictMatcher'
import { shapeBackPhotoHighlights } from '@/utils/backPhotoHighlights'
import useHighlightCache from '@/composables/useHighlightCache'

export interface BackPhotoHighlights { width: number; height: number; highlights: IngredientHighlight[] }

const MAX_SIDE = 1600
// One photo is read at a time, and each photo only once per app run.
const done = new Map<string, Promise<BackPhotoHighlights | null>>()
let queue: Promise<unknown> = Promise.resolve()

/** The photo scaled down to at most MAX_SIDE and encoded as a raw base64 JPEG, for the on-device reader. */
async function photoToBase64(url: string): Promise<string | null> {
  const res = await fetch(url, { mode: 'cors' })
  if (!res.ok) return null
  const bitmap = await createImageBitmap(await res.blob())
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1] ?? null
}

async function read(url: string, status: string): Promise<BackPhotoHighlights | null> {
  try {
    const { allHighlights, fetchHighlightsWithCache } = useHighlightCache()
    if (!allHighlights.value.length) await fetchHighlightsWithCache()
    if (!allHighlights.value.length) return null
    const base64 = await photoToBase64(url)
    if (!base64) return null
    const frame = await LiveText.recognizeImage({ base64 })
    const hits = createLiveMatcher(allHighlights.value)(frame)
    const highlights = shapeBackPhotoHighlights(hits, status)
    return highlights.length ? { width: frame.width, height: frame.height, highlights } : null
  } catch {
    return null
  }
}

/**
 * Finds, on a product's back photo, the words that made it Syubhah or Haram, with their positions.
 * Runs on the device (ML Kit on Android, Apple Vision on iOS): nothing is uploaded and nothing is billed.
 * Resolves to null where it cannot run (web build), when the photo cannot be read, or when nothing is flagged.
 */
export function backPhotoHighlights(url: string, status: string): Promise<BackPhotoHighlights | null> {
  if (!isLiveVerdictSupported() || status === 'Halal') return Promise.resolve(null)
  const key = `${status}|${url}`
  let job = done.get(key)
  if (!job) {
    job = queue.then(() => read(url, status))
    queue = job.catch(() => null)
    done.set(key, job)
  }
  return job
}
