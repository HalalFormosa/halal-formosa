import { Capacitor } from '@capacitor/core'
import { Share } from '@capacitor/share'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { blobToBase64 } from '@/utils/imageHelpers'

// Share links for marketplace products and stores. They are https links on the app domain, so a phone with
// the app installed opens the app (iOS universal links, Android app links) and everyone else gets the web app.
const BASE = 'https://app.halalformosa.com'

const ID = /^[0-9A-Za-z_-]{1,64}$/

export const storeProductLink = (id: string) => `${BASE}/store/product/${encodeURIComponent(id)}`
export const storeLink = (id: string) => `${BASE}/store/merchant/${encodeURIComponent(id)}`
export const storeDropLink = (id: string) => `${BASE}/store/drop/${encodeURIComponent(id)}`

export interface ShareLinkInput {
  id: string
  title: string
  /** Second line, e.g. the price and the store name. */
  detail?: string
  photoUrl?: string | null
  dialogTitle: string
}

async function shareWithPhoto(link: string, p: ShareLinkInput): Promise<boolean> {
  const text = `${p.title}${p.detail ? `\n${p.detail}` : ''}\n🔗 ${link}\n\nShared via Halal Formosa 🕌`

  try {
    if (p.photoUrl && /^https:\/\//.test(p.photoUrl)) {
      const blob = await (await fetch(p.photoUrl)).blob()
      if (Capacitor.isNativePlatform()) {
        const path = `share-store-${p.id}.jpg`
        await Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: Directory.Cache })
        const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
        await Share.share({ title: p.title, text, files: [uri], dialogTitle: p.dialogTitle })
        return true
      }
      const file = new File([blob], `${p.id}.jpg`, { type: blob.type || 'image/jpeg' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: p.title, text })
        return true
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') return false // the person closed the sheet
    /* the photo could not be attached: share the text and link instead */
  }

  try {
    await Share.share({ title: p.title, text, dialogTitle: p.dialogTitle })
    return true
  } catch {
    return false
  }
}

/** Resolves true when the share sheet was shown. */
export async function shareStoreProduct(p: ShareLinkInput): Promise<boolean> {
  if (!ID.test(p.id)) return false
  return shareWithPhoto(storeProductLink(p.id), p)
}

export async function shareStoreDrop(p: ShareLinkInput): Promise<boolean> {
  if (!ID.test(p.id)) return false
  return shareWithPhoto(storeDropLink(p.id), p)
}

export async function shareStore(p: ShareLinkInput): Promise<boolean> {
  if (!ID.test(p.id)) return false
  return shareWithPhoto(storeLink(p.id), p)
}
