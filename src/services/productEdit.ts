import { supabase } from '@/plugins/supabaseClient'

/** Updates a product, and throws unless a row was really saved: row security refuses an edit without an error. */
export async function saveProductEdit(id: string, values: Record<string, unknown>): Promise<void> {
  const { data, error } = await supabase.from('products').update(values).eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error() // no message: the form shows its translated "unexpected error"
}
