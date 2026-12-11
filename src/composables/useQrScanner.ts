import { onBeforeUnmount, ref } from 'vue'
import { Html5Qrcode } from 'html5-qrcode'

/** Camera QR scanning into the element with `elementId` (same approach as the offer redeem screen). */
export function useQrScanner(elementId: string) {
  const scanning = ref(false)
  const denied = ref(false)
  let scanner: Html5Qrcode | null = null

  async function stop() {
    if (scanner) {
      try { if (scanner.isScanning) await scanner.stop() } catch { /* already stopped */ }
      try { scanner.clear() } catch { /* ignore */ }
      scanner = null
    }
    scanning.value = false
  }

  /** Starts the camera; `onCode` runs once per decoded code and the camera stays on until `stop()`. */
  async function start(onCode: (text: string) => void) {
    if (scanning.value) return
    denied.value = false
    scanning.value = true
    try {
      scanner = new Html5Qrcode(elementId)
      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decoded) => onCode(decoded),
        () => { /* per-frame decode misses are normal */ },
      )
    } catch {
      await stop()
      denied.value = true
    }
  }

  onBeforeUnmount(stop)
  return { scanning, denied, start, stop }
}
