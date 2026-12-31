// PREVIEW ONLY: everything in "Learn about Islam" from every source, newest first.
import { computed, ref } from 'vue'
import { listLearn, videoCover, type LearnItem } from './communityLearn'
import { useIslamTaiwanLearn } from './useIslamTaiwanLearn'
import { useFormmitLearn } from './useFormmitLearn'

export interface FeedItem {
  key: string
  kind: 'course' | 'article'
  title: string
  image: string | null
  lessons: number
  languages: string[]
  by: string
  logo: string | null
  /** When the source published it. */
  at: string
  /** When the source last changed it, if it says. */
  updated?: string
  /** A screen in the app, or the source's own page. */
  to?: string
  href?: string
}

const ISLAMTAIWAN = { by: 'IslamTaiwan', logo: 'https://www.islamtaiwan.com/icons/app-icon-transparent-bg.png' }
const FORMMIT = { by: 'FORMMIT', logo: 'https://formmit.or.id/wp-content/uploads/2025/07/Bendera_FORMMIT.png' }

export function useLearnFeed() {
  const theirs = useIslamTaiwanLearn()
  const formmit = useFormmitLearn()
  const added = ref<LearnItem[]>([])
  const reload = async () => { added.value = await listLearn({ publishedOnly: true }) }

  const items = computed<FeedItem[]>(() => [
    ...added.value.map(i => ({
      key: i.id, kind: i.kind, title: i.title, lessons: i.lessons?.length ?? 0, languages: [],
      image: i.kind === 'course' ? videoCover(i.lessons?.[0]?.video_id) : i.communities?.logo_url ?? null,
      by: i.communities?.name ?? '', logo: i.communities?.logo_url ?? null,
      at: i.created_at, to: `/dev/partner-${i.kind}/${i.id}`,
    })),
    ...theirs.value.courses.map(c => ({
      ...ISLAMTAIWAN, key: c.slug, kind: 'course' as const, title: c.title, image: c.image, lessons: c.lessons,
      languages: c.languages, at: (c as { added?: string }).added ?? '', updated: (c as { updated?: string }).updated, to: `/dev/partner-course/${c.slug}`,
    })),
    ...theirs.value.articles.map(a => ({
      ...ISLAMTAIWAN, key: a.slug, kind: 'article' as const, title: a.title, image: a.image, lessons: 0,
      languages: [], at: (a as { added?: string }).added ?? '', updated: (a as { updated?: string }).updated, to: `/dev/partner-article/${a.slug}`,
    })),
    ...formmit.value.map(f => ({
      ...FORMMIT, key: f.url, kind: f.kind, title: f.title, image: f.image, lessons: f.lessons,
      languages: [], at: f.added, updated: f.updated, href: f.url,
    })),
  ].sort((a, b) => Date.parse(b.at || '1970-01-01') - Date.parse(a.at || '1970-01-01')))

  return { items, reload }
}
