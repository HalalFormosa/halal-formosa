import { ref } from 'vue'
import { supabase } from '@/plugins/supabaseClient'
import { isValidBarcodeFormat } from '@/utils/barcodeValidator'

/** A barcode people scanned that is not in the database. No statistics: those stay on the admin page. */
export interface MissingBarcode {
    barcode: string
    name: string | null
    brand: string | null
    picture: string | null
}

export interface MissingBarcodes {
    visible: boolean
    rows: MissingBarcode[]
}

/**
 * The app_config row 'home_missing_barcodes' (admin, public or off), read with the version check at start-up.
 * It only saves non-admins a request: the database function enforces the same setting.
 */
export const missingBarcodesAudience = ref('admin')

export async function fetchMissingBarcodes(): Promise<MissingBarcodes> {
    const { data, error } = await supabase.rpc('home_missing_barcodes', { p_limit: 30 })
    if (error) throw error
    const result = data as { visible: boolean; rows: (MissingBarcode & { has_picture: boolean })[] }
    return {
        visible: result.visible === true,
        rows: (result.rows ?? [])
            // A misread code cannot be submitted, so it is not worth listing.
            .filter((r) => isValidBarcodeFormat(r.barcode))
            .map(({ has_picture, ...r }) => ({
                ...r,
                picture: has_picture ? supabase.storage.from('barcode-thumbnails').getPublicUrl(r.barcode).data.publicUrl : null,
            })),
    }
}
