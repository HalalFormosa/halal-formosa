import { modalController } from '@ionic/vue'

/** Shows a picture full screen inside the app instead of handing the link to the browser. */
export async function openImageViewer(src: string): Promise<void> {
  const ImageViewer = (await import('@/components/store/ImageViewer.vue')).default
  const modal = await modalController.create({ component: ImageViewer, componentProps: { src } })
  await modal.present()
}
