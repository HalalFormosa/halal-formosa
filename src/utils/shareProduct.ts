import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { blobToBase64, productThumbUrl } from '@/utils/imageHelpers'

export interface ShareProductInput {
  name: string
  statusLabel: string
  barcode: string
  photoUrl: string | null
  dialogTitle: string
}

export const productLink = (barcode: string) => `https://app.halalformosa.com/item/${barcode}`

/**
 * Shares a product the way a reel is shared: the photo goes along with a caption and the product link, so the
 * receiving app shows the picture. Uses the stored thumbnail (free); any failure to attach the photo falls back to
 * sharing the text and link alone. Resolves true when the share sheet was shown.
 */
export async function shareProduct(p: ShareProductInput): Promise<boolean> {
  const link = productLink(p.barcode)
  const text = `${p.name} (${p.statusLabel})\n🔗 ${link}\n\nShared via Halal Formosa 🕌`
  const thumb = productThumbUrl(p.photoUrl)

  try {
    if (thumb) {
      const blob = await (await fetch(thumb)).blob()
      if (Capacitor.isNativePlatform()) {
        const path = `share-${p.barcode}.jpg`
        await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Cache })
        const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
        await Share.share({ title: p.name, text, files: [uri], dialogTitle: p.dialogTitle })
        return true
      }
      const file = new File([blob], `${p.barcode}.jpg`, { type: blob.type || 'image/jpeg' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: p.name, text })
        return true
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return false // the person closed the sheet
    /* the photo could not be attached: share the text and link instead */
  }

  try {
    await Share.share({ title: p.name, text, dialogTitle: p.dialogTitle })
    return true
  } catch {
    return false
  }
}
