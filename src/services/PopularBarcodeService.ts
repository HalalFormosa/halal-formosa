import { supabase } from '@/plugins/supabaseClient'

/** A missing barcode that other people are looking for. `bonus` is the XP to promise (0 = none). */
export interface PopularBarcode {
  popular: boolean
  bonus: number
}

/** Never throws: without an answer the normal "not found" screen stays. */
export async function checkPopularBarcode(barcode: string): Promise<PopularBarcode> {
  const none = { popular: false, bonus: 0 }
  if (!/^\d{8,14}$/.test(barcode)) return none
  try {
    const { data, error } = await supabase.rpc('popular_missing_barcode', { p_barcode: barcode })
    if (error || !data) return none
    return { popular: data.popular === true, bonus: Number(data.bonus) || 0 }
  } catch {
    return none
  }
}
