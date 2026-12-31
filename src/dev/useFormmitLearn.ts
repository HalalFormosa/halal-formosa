// PREVIEW ONLY: follows formmit.or.id's public WordPress API, so new courses and articles show
// without an update. Order: the last copy kept on this device, then their live site.
import { ref } from 'vue'

export interface FormmitItem {
  kind: 'course' | 'article'; title: string; detail: string; url: string; image: string | null; lessons: number; added: string; updated: string
}

const API = 'https://formmit.or.id/wp-json/wp/v2/'
const KEY = 'preview-formmit-learn-3'
const FRESH_MS = 60 * 60 * 1000

async function get(path: string): Promise<any[]> {
  const response = await fetch(API + path, { signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error(`${response.status} ${path}`)
  return response.json()
}

const text = (html: string) => new DOMParser().parseFromString(html, 'text/html').documentElement.textContent ?? ''
const picture = (x: any): string | null => {
  const media = x._embedded?.['wp:featuredmedia']?.[0]
  return media?.media_details?.sizes?.medium?.source_url ?? media?.source_url ?? null
}

async function read(): Promise<FormmitItem[]> {
  const list = '?per_page=20&orderby=date&_embed=wp:featuredmedia'
  const [courses, posts] = await Promise.all([get('courses' + list), get('posts' + list)])
  // A lesson's address sits under its course's address. 100 per request is WordPress's limit.
  const lessons: any[] = []
  for (let page = 1; page <= 5; page++) {
    const batch = await get(`lesson?per_page=100&page=${page}&_fields=link`)
    lessons.push(...batch)
    if (batch.length < 100) break
  }
  return [
    ...courses.map(c => {
      const n = lessons.filter(l => l.link.startsWith(c.link)).length
      return { kind: 'course' as const, title: text(c.title.rendered), detail: n ? `Kursus · ${n} pelajaran` : 'Kursus', url: c.link, image: picture(c), lessons: n, added: c.date_gmt + 'Z', updated: c.modified_gmt + 'Z' }
    }),
    ...posts.map(p => ({ kind: 'article' as const, title: text(p.title.rendered), detail: 'Artikel', url: p.link, image: picture(p), lessons: 0, added: p.date_gmt + 'Z', updated: p.modified_gmt + 'Z' })),
  ]
}

function stored(): { at: number; items: FormmitItem[] } | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { return null }
}

const items = ref<FormmitItem[]>(stored()?.items ?? [])
let loading = false

async function refresh() {
  if (loading || Date.now() - (stored()?.at ?? 0) < FRESH_MS) return
  loading = true
  try {
    const theirs = await read()
    // An empty answer keeps what is already on screen.
    if (!theirs.length) return
    items.value = theirs
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), items: theirs }))
  } catch (e) {
    console.warn('[FORMMIT preview] could not refresh', e)
  } finally {
    loading = false
  }
}

export function useFormmitLearn() {
  void refresh()
  return items
}
