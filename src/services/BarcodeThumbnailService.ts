import { supabase } from '@/plugins/supabaseClient'
import { fitWithin } from '@/utils/chatImages'

// Small copies of Open Food Facts photos, shared with the admin console. Only admins can list or add them.
const BUCKET = 'barcode-thumbnails'
const MAX_SIDE = 320
const QUALITY = 0.8

const bucket = () => supabase.storage.from(BUCKET)
const publicUrl = (barcode: string) => bucket().getPublicUrl(barcode).data.publicUrl

async function shrink(image: Blob): Promise<Blob> {
    const bitmap = await createImageBitmap(image)
    try {
        const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_SIDE)
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('image_unreadable')
        ctx.drawImage(bitmap, 0, 0, width, height)
        const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY))
        // A webview that cannot write WebP hands back a PNG instead, which is far larger.
        let out = await encode('image/webp')
        if (out?.type !== 'image/webp') out = await encode('image/jpeg')
        if (!out) throw new Error('image_unreadable')
        return out
    } finally {
        bitmap.close()
    }
}

export const BarcodeThumbnailService = {
    /** Our own copies, by barcode. Barcodes without one are left out. */
    async stored(barcodes: string[]): Promise<Record<string, string>> {
        if (!barcodes.length) return {}
        // Signing is the one call that says, for many files at once, which of them exist. The links are not used.
        const { data, error } = await bucket().createSignedUrls(barcodes, 60)
        if (error) throw error
        return Object.fromEntries((data ?? []).filter((f) => !f.error && f.path).map((f) => [f.path!, publicUrl(f.path!)]))
    },

    /** Keeps a small copy of a photo, so the next visit does not need Open Food Facts. */
    async save(barcode: string, url: string): Promise<void> {
        const response = await fetch(url, { credentials: 'omit' })
        if (!response.ok) throw new Error('download_failed')
        const image = await shrink(await response.blob())
        const { error } = await bucket().upload(barcode, image, { contentType: image.type, cacheControl: '31536000', upsert: false })
        if (error) throw error
    },
}
