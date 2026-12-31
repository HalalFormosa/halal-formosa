// PREVIEW ONLY: our daily copy of IslamTaiwan's public courses and articles (islamtaiwan-learn-sync).
// Phones read this, never their server: they agreed to one read a day.
import { supabase } from '@/plugins/supabaseClient'

export async function readCopy<T>(kind: 'list' | 'course' | 'article', slug = ''): Promise<T | null> {
  const { data, error } = await supabase.from('islamtaiwan_learn').select('data').eq('kind', kind).eq('slug', slug).maybeSingle()
  if (error) throw error
  return (data?.data as T) ?? null
}
