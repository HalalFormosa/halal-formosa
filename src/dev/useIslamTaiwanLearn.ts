// PREVIEW ONLY: reads IslamTaiwan's public courses and articles, so new ones show without an update.
// Order: the last copy kept on this device (or the bundled one), then their live data.
import { ref } from 'vue'
import snapshot from './islamtaiwanLearn.json'

export type Learn = typeof snapshot

const API = 'https://islam-taiwan.herokuapp.com/graphql'
const KEY = 'preview-islamtaiwan-learn-3'
const FRESH_MS = 60 * 60 * 1000
const QUERY = `{
  videoCourses(limit: -1, sort: "created_at:desc") { title slug created_at updated_at thumbnail { url formats } languages { name } video_lessons { id } }
  contents(limit: 6, sort: "created_at:desc") { title slug created_at updated_at content_type { name } image { url formats } }
}`

const picture = (x: any): string | null => {
  const file = Array.isArray(x) ? x[0] : x
  return file?.formats?.small?.url ?? file?.url ?? null
}

function stored(): { at: number; data: Learn } | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

const data = ref<Learn>(stored()?.data ?? snapshot)
let loading = false

async function refresh() {
  if (loading || Date.now() - (stored()?.at ?? 0) < FRESH_MS) return
  loading = true
  try {
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: QUERY }),
      signal: AbortSignal.timeout(20000),
    })
    const { data: theirs } = await response.json()
    // An empty or broken answer keeps what is already on screen.
    if (!theirs?.videoCourses?.length || !theirs?.contents?.length) return
    data.value = {
      courses: theirs.videoCourses.map((c: any) => ({
        title: c.title, slug: c.slug, added: c.created_at, updated: c.updated_at, image: picture(c.thumbnail),
        lessons: c.video_lessons?.length ?? 0, languages: (c.languages ?? []).map((l: any) => l.name),
      })),
      articles: theirs.contents.map((c: any) => ({
        title: c.title, slug: c.slug, added: c.created_at, updated: c.updated_at, type: c.content_type?.name ?? null, image: picture(c.image),
      })),
    } as Learn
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
