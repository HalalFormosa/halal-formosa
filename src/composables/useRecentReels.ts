import { ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import { useHomeData } from '@/composables/useHomeData'
import { SocialMediaService, type SocialPost } from '@/services/SocialMediaService'

/** Our recent Instagram and TikTok posts, newest first: the same list (and cache) as What's New on Home. */
export function useRecentReels() {
  const reels = ref<SocialPost[]>([])
  const { withCache } = useHomeData()
  const latest = (table: string) => supabase.from(table).select('*').order('timestamp', { ascending: false }).limit(10)

  async function load() {
    try {
      const all: SocialPost[] = await withCache('community_reels', async () => {
        const [ig, tt] = await Promise.all([latest('instagram_posts'), latest('tiktok_posts')])
        return SocialMediaService.mergeSocialPosts(ig.data, tt.data)
      })
      // TikTok refuses to play its video files inside other apps, so the sneak peek needs Instagram's.
      const playable = all.filter((r) => r.video_url?.includes('cdninstagram'))
      reels.value = playable.length ? playable : all
    } catch {
      /* a bonus card: the feed works without it */
    }
  }

  return { reels, load }
}
