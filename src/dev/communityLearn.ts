// PREVIEW ONLY: courses and articles added by communities (docs/plans/PENDING_community_learn.sql).
import { supabase } from '@/plugins/supabaseClient'

export interface LearnLesson { title: string; video_id: string }
export interface LearnItem {
  id: string
  community_id: string
  kind: 'course' | 'article'
  title: string
  description: string | null
  body: string | null
  lessons: LearnLesson[] | null
  status: 'pending' | 'published' | 'hidden'
  created_at: string
  communities: { name: string; slug: string; logo_url: string | null } | null
}

const COLUMNS = 'id, community_id, kind, title, description, body, lessons, status, created_at, communities(name, slug, logo_url)'

export const youtubeId = (url: string) =>
  url.trim().match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})/)?.[1] ?? null

export const videoCover = (id: string | undefined) => (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null)

// Lists show nothing extra if the table is not there yet.
export async function listLearn(filter: { communityId?: string; publishedOnly?: boolean } = {}): Promise<LearnItem[]> {
  let query = supabase.from('learn_items').select(COLUMNS).order('created_at', { ascending: false }).limit(100)
  if (filter.communityId) query = query.eq('community_id', filter.communityId)
  if (filter.publishedOnly) query = query.eq('status', 'published')
  const { data, error } = await query
  if (error) console.warn('[learn preview]', error.message)
  return (data ?? []) as unknown as LearnItem[]
}

export async function getLearn(id: string): Promise<LearnItem | null> {
  const { data } = await supabase.from('learn_items').select(COLUMNS).eq('id', id).maybeSingle()
  return data as unknown as LearnItem | null
}

export const isCommunityItem = (slug: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(slug)
