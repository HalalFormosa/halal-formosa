import { alertController, toastController } from '@ionic/vue'
import { useI18n } from 'vue-i18n'
import { eventErrorCode } from '@/services/EventsService'

/** Toasts, error text and the "type a reason" prompt shared by the community and event screens. */
export function useEventsUi() {
  const { t } = useI18n()

  async function toast(message: string, color: 'success' | 'danger' | 'medium' = 'success') {
    const el = await toastController.create({ message, duration: 2600, color, position: 'bottom' })
    await el.present()
  }

  /** Shows the friendly text for an RPC error code, or the generic error. */
  async function showError(err: unknown) {
    const code = eventErrorCode(err)
    console.warn('[events]', err)
    await toast(code ? t(`events.errors.${code}`) : t('common.error'), 'danger')
  }

  /** Asks for a reason (required). Resolves to the text, or null when cancelled. */
  async function askReason(header: string, placeholder: string): Promise<string | null> {
    return new Promise((resolve) => {
      alertController.create({
        header,
        inputs: [{ name: 'reason', type: 'textarea', placeholder, attributes: { maxlength: 300 } }],
        buttons: [
          { text: t('common.cancel'), role: 'cancel', handler: () => resolve(null) },
          {
            text: t('common.ok'),
            handler: (v: { reason?: string }) => {
              const r = (v.reason ?? '').trim()
              if (!r) return false // keep the dialog open until there is a reason
              resolve(r)
              return true
            },
          },
        ],
      }).then((a) => a.present())
    })
  }

  return { toast, showError, askReason }
}

/** Local date + time of an event for lists, in the user's language. */
export function formatEventWhen(startsAt: string, endsAt: string, locale: string): string {
  const s = new Date(startsAt)
  const e = new Date(endsAt)
  const day = s.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' })
  const time = (d: Date) => d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
  return `${day} · ${time(s)}–${time(e)}`
}
