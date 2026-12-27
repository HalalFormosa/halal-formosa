import { supabase } from '@/plugins/supabaseClient'
import { loadImageFromFile } from '@/utils/imageHelpers'

const BUCKET = 'chat-images'
const MAX_EDGE = 1280
/** The bucket refuses anything bigger; a normal photo comes out near 200 KB. */
const MAX_BYTES = 1024 * 1024
/** Pictures each person can send in one chat. The database enforces the same number. */
export const CHAT_PICTURE_LIMIT = 3

/** How many pictures this person has sent in a chat. Asked of the server: the screen may not have every message. */
export async function countChatPictures(conversationId: string, userId: string): Promise<number> {
  const { count } = await supabase.from('store_chat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('conversation_id', conversationId)
    .like('image_url', `${conversationId}/${userId}/%`)
  return count ?? 0
}

/** The size a picture is drawn at: never enlarged, longest edge at most 1280 px. */
export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/** Shrinks a picture to a small JPEG before it leaves the phone. */
export async function compressChatImage(file: Blob): Promise<Blob> {
  const img = await loadImageFromFile(file)
  const { width, height } = fitWithin(img.naturalWidth || img.width, img.naturalHeight || img.height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('image_unreadable')
  ctx.fillStyle = '#fff' // JPEG has no transparency
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  for (const quality of [0.72, 0.5]) {
    const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', quality))
    if (blob && blob.size <= MAX_BYTES) return blob
  }
  throw new Error('image_too_big')
}

/** Uploads a chat picture; returns the path kept in store_chat_messages.image_url. */
export async function uploadChatImage(conversationId: string, userId: string, file: Blob): Promise<string> {
  const path = `${conversationId}/${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(path, await compressChatImage(file), { contentType: 'image/jpeg' })
  if (error) throw error
  return path
}

/** Links for chat pictures, by stored path. They work for an hour. */
export async function chatImageUrls(paths: string[]): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600)
  return Object.fromEntries((data || []).filter(f => f.path && f.signedUrl).map(f => [f.path as string, f.signedUrl as string]))
}
