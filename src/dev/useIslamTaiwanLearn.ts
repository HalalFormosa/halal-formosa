// PREVIEW ONLY: IslamTaiwan's courses and articles, from the copy our server takes once a day.
// Order: the last copy kept on this device (or the bundled one), then ours.
import { ref } from 'vue'
import snapshot from './islamtaiwanLearn.json'
import { readCopy } from './islamTaiwanCopy'

export type Learn = typeof snapshot

const KEY = 'preview-islamtaiwan-learn-4'
const FRESH_MS = 6 * 60 * 60 * 1000

function stored(): { at: number; data: Learn } | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

const data = ref<Learn>(stored()?.data ?? snapshot)
let loading = false

async function refresh() {
  if (loading || Date.now() - (stored()?.at ?? 0) < FRESH_MS) return
  loading = true
  try {
    const copy = await readCopy<Learn>('list')
    // A missing copy keeps what is already on screen.
    if (!copy?.courses?.length || !copy?.articles?.length) return
    data.value = copy
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), data: data.value }))
  } catch (e) {
    console.warn('[IslamTaiwan preview] could not refresh', e)
  } finally {
    loading = false
  }
}

export function useIslamTaiwanLearn() {
  void refresh()
  return data
}
