import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import EventCheckInView from '@/views/community/EventCheckInView.vue'
import EventDoorView from '@/views/community/EventDoorView.vue'
import { EventsService } from '@/services/EventsService'
import { doorPayload, passPayload } from '@/utils/eventQr'

const EVENT = '3f2b6c1e-9a47-4d0b-8c55-1e2f3a4b5c6d'
const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'
const UID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const CODE = 'abcdef012345'

const ui = vi.hoisted(() => ({
  decode: null as null | ((text: string) => void),
  alertAnswer: true as boolean,
}))

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box,
    IonButton: { props: ['disabled'], template: '<button type="button" :disabled="disabled"><slot /></button>' },
    // runs at once so the views load their data
    onIonViewWillEnter: (cb: () => void) => { cb() },
    onIonViewWillLeave: vi.fn(),
    alertController: {
      create: vi.fn(async (o: { buttons: { role?: string; handler: () => void }[] }) => ({
        present: () => { (ui.alertAnswer ? o.buttons.find((b) => b.role !== 'cancel') : o.buttons.find((b) => b.role === 'cancel'))!.handler() },
      })),
    },
    toastController: { create: vi.fn(async () => ({ present: vi.fn() })) },
  }
})
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: EVENT } }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@capacitor/geolocation', () => ({ Geolocation: { getCurrentPosition: vi.fn(async () => ({ coords: { latitude: 25.04, longitude: 121.56 } })) } }))
// jsdom has no canvas: the real image is checked in the browser. Here the payload becomes the image text.
vi.mock('qrcode', () => ({ default: { toDataURL: async (text: string) => 'data:image/png;base64,' + btoa(text) } }))
vi.mock('html5-qrcode', () => ({
  Html5Qrcode: class {
    isScanning = false
    async start(_c: unknown, _cfg: unknown, onDecode: (text: string) => void) { ui.decode = onDecode; this.isScanning = true }
    async stop() { this.isScanning = false }
    clear() {}
  },
}))

const event = {
  id: EVENT, title: 'Community Iftar', community: { id: 'c1', slug: 'ntu', name: 'NTU MSA', type: 'student_association', logo_url: null },
} as never

function mountView(component: unknown) {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } })
  return mount(component as never, { global: { plugins: [i18n] } })
}

describe('EventCheckInView (attendee)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    ui.decode = null
    ui.alertAnswer = true
    vi.spyOn(EventsService, 'getEvent').mockResolvedValue(event)
  })

  async function scan(text: string) {
    const v = mountView(EventCheckInView)
    await flushPromises()
    await v.get('[data-testid="scan-door"]').trigger('click')
    await flushPromises()
    ui.decode!(text)
    await flushPromises()
    return v
  }

  it('asks to share the name and checks in with the answer', async () => {
    const checkIn = vi.spyOn(EventsService, 'checkIn').mockResolvedValue({ status: 'ok', points: 5 })
    const v = await scan(doorPayload(EVENT, CODE))
    expect(checkIn).toHaveBeenCalledWith(EVENT, CODE, true)
    expect(v.get('[data-testid="checkin-result"]').text()).toContain("You're checked in")
    expect(v.get('[data-testid="checkin-result"]').text()).toContain('+5 points')
  })

  it('treats "keep it private" as no', async () => {
    ui.alertAnswer = false
    const checkIn = vi.spyOn(EventsService, 'checkIn').mockResolvedValue({ status: 'ok', points: 0 })
    await scan(doorPayload(EVENT, CODE))
    expect(checkIn).toHaveBeenCalledWith(EVENT, CODE, false)
  })

  it('does not call the server for a QR of another event or a product barcode', async () => {
    const checkIn = vi.spyOn(EventsService, 'checkIn').mockResolvedValue({ status: 'ok' })
    let v = await scan(doorPayload(OTHER, CODE))
    expect(v.get('[data-testid="checkin-result"]').text()).toContain('different event')
    v = await scan('4710088412345')
    expect(v.get('[data-testid="checkin-result"]').text()).toContain('not an event QR')
    expect(checkIn).not.toHaveBeenCalled()
  })

  it('shows friendly text, never the raw status', async () => {
    vi.spyOn(EventsService, 'checkIn').mockResolvedValue({ status: 'invalid_code' })
    const v = await scan(doorPayload(EVENT, CODE))
    const text = v.get('[data-testid="checkin-result"]').text()
    expect(text).toContain('did not work')
    expect(text).not.toContain('invalid_code')
  })

  it('shows the personal pass as a QR', async () => {
    vi.spyOn(EventsService, 'getPass').mockResolvedValue(`${UID}.0123456789abcdef0123`)
    const v = mountView(EventCheckInView)
    await flushPromises()
    await v.get('[data-testid="show-pass"]').trigger('click')
    await flushPromises()
    expect(v.find('[data-testid="pass-box"]').exists()).toBe(true)
    expect(v.find('[data-testid="qr-image"]').attributes('src')).toMatch(/^data:image\/png/)
  })

  it('checks in by location and explains when too far', async () => {
    const gps = vi.spyOn(EventsService, 'checkInGps').mockResolvedValue({ status: 'too_far', distance_m: 900 })
    const v = mountView(EventCheckInView)
    await flushPromises()
    await v.get('[data-testid="use-location"]').trigger('click')
    await flushPromises()
    expect(gps).toHaveBeenCalledWith(EVENT, 25.04, 121.56)
    expect(v.get('[data-testid="checkin-result"]').text()).toContain('too far')
  })
})

describe('EventCheckInView outside the check-in hours', () => {
  const at = (start: number, end: number) => ({
    ...(event as object), starts_at: new Date(Date.now() + start * 60000).toISOString(), ends_at: new Date(Date.now() + end * 60000).toISOString(),
  }) as never
  const off = (v: ReturnType<typeof mountView>) => ['scan-door', 'use-location', 'show-pass'].map((id) => v.get(`[data-testid="${id}"]`).attributes('disabled') !== undefined)

  it('says when check-in opens, keeps the pass usable, and opens by itself', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: new Date(2026, 11, 19, 9, 0) })
    try {
      vi.spyOn(EventsService, 'getEvent').mockResolvedValue(at(60, 540)) // 10:00 to 18:00
      const v = mountView(EventCheckInView)
      await flushPromises()
      expect(v.get('[data-testid="checkin-closed"]').text()).toMatch(/opens Sat, Dec 19.*9:30/)
      expect(off(v)).toEqual([true, true, false])
      await vi.advanceTimersByTimeAsync(30 * 60000)
      expect(v.find('[data-testid="checkin-closed"]').exists()).toBe(false)
      expect(off(v)).toEqual([false, false, false])
      v.unmount()
    } finally { vi.useRealTimers() }
  })

  it('stays open for an hour after the end, then says it is closed', async () => {
    const get = vi.spyOn(EventsService, 'getEvent').mockResolvedValue(at(-300, -30))
    let v = mountView(EventCheckInView)
    await flushPromises()
    expect(v.find('[data-testid="checkin-closed"]').exists()).toBe(false)
    v.unmount()
    get.mockResolvedValue(at(-300, -90))
    v = mountView(EventCheckInView)
    await flushPromises()
    expect(v.get('[data-testid="checkin-closed"]').text()).toContain('is closed')
    expect(off(v)).toEqual([true, true, false])
    v.unmount()
  })
})

describe('EventDoorView (organizer)', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    ui.decode = null
    vi.spyOn(EventsService, 'getEvent').mockResolvedValue(event)
    vi.spyOn(EventsService, 'getAttendance').mockResolvedValue({
      checked_in: 7, walkins: 2, brothers: 3, sisters: 4, other_or_unknown: 0, checked_in_privately: 5,
      names: [{ name: 'Aisha', avatar_url: null, is_private: false }, { name: null, avatar_url: null, is_private: true }],
    })
    vi.spyOn(EventsService, 'getInsights').mockResolvedValue({
      going: 12, interested: 4, checked_in: 7, walkins: 2, show_up_rate: 58, new_attendees: '<5', returning_attendees: 5, deep: false,
    })
  })

  it('shows the rotating QR, the counts and only shared names', async () => {
    vi.spyOn(EventsService, 'doorCode').mockResolvedValue({ code: CODE, window: 1, expires_in: 20 })
    const v = mountView(EventDoorView)
    await flushPromises()
    await vi.waitFor(() => expect(v.find('[data-testid="qr-image"]').exists()).toBe(true))
    expect(atob(v.get('[data-testid="qr-image"]').attributes('src')!.split(',')[1])).toBe(doorPayload(EVENT, CODE))
    expect(v.get('[data-testid="door-stats"]').text()).toContain('7')
    expect(v.get('[data-testid="door-stats"]').text()).toContain('9') // 7 checked in + 2 walk-ins
    expect(v.get('[data-testid="door-names"]').text()).toContain('Aisha')
    expect(v.get('[data-testid="door-names"]').text()).toContain('Private profile')
    expect(v.get('[data-testid="door-insights"]').text()).toContain('58%')
    expect(v.get('[data-testid="door-insights"]').text()).toContain('<5')
    v.unmount()
  })

  it('explains a closed door instead of showing a QR', async () => {
    vi.spyOn(EventsService, 'doorCode').mockRejectedValue(new Error('door_closed'))
    const v = mountView(EventDoorView)
    await flushPromises()
    expect(v.find('[data-testid="qr-image"]').exists()).toBe(false)
    expect(v.get('[data-testid="door-problem"]').text()).toContain('door is closed')
    v.unmount()
  })

  const at = (start: number, end: number) => ({
    ...(event as object), starts_at: new Date(Date.now() + start * 60000).toISOString(), ends_at: new Date(Date.now() + end * 60000).toISOString(),
  }) as never
  const off = (v: ReturnType<typeof mountView>) => ['walkin-minus', 'walkin-plus', 'scan-pass'].map((id) => v.get(`[data-testid="${id}"]`).attributes('disabled') !== undefined)

  it('says when the door opens, then opens by itself', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(2026, 11, 19, 9, 0) })
    try {
      vi.spyOn(EventsService, 'getEvent').mockResolvedValue(at(60, 540)) // 10:00 to 18:00
      const code = vi.spyOn(EventsService, 'doorCode').mockRejectedValue(new Error('door_closed'))
      const v = mountView(EventDoorView)
      await vi.advanceTimersByTimeAsync(1000)
      expect(v.get('[data-testid="door-problem"]').text()).toMatch(/opens Sat, Dec 19.*9:30/)
      expect(off(v)).toEqual([true, true, true])
      expect(code).toHaveBeenCalledTimes(1)
      code.mockResolvedValue({ code: CODE, window: 1, expires_in: 20 })
      await vi.advanceTimersByTimeAsync(30 * 60000)
      expect(v.find('[data-testid="door-problem"]').exists()).toBe(false)
      expect(off(v)).toEqual([false, false, false])
      v.unmount()
    } finally { vi.useRealTimers() }
  })

  it('keeps walk-ins for 6 hours after the end, but not pass scanning', async () => {
    vi.spyOn(EventsService, 'doorCode').mockRejectedValue(new Error('door_closed'))
    const get = vi.spyOn(EventsService, 'getEvent').mockResolvedValue(at(-300, -120))
    let v = mountView(EventDoorView)
    await flushPromises()
    expect(v.get('[data-testid="door-problem"]').text()).toContain('closes an hour after the end')
    expect(off(v)).toEqual([false, false, true])
    v.unmount()
    get.mockResolvedValue(at(-600, -400))
    v = mountView(EventDoorView)
    await flushPromises()
    expect(off(v)).toEqual([true, true, true])
    v.unmount()
  })

  it('counts a walk-in', async () => {
    vi.spyOn(EventsService, 'doorCode').mockResolvedValue({ code: CODE, window: 1, expires_in: 20 })
    const walkin = vi.spyOn(EventsService, 'walkin').mockResolvedValue(3)
    const v = mountView(EventDoorView)
    await flushPromises()
    await v.get('[data-testid="walkin-plus"]').trigger('click')
    await flushPromises()
    expect(walkin).toHaveBeenCalledWith(EVENT, 1)
    expect(v.get('[data-testid="door-stats"]').text()).toContain('10')
    v.unmount()
  })

  it('checks someone in from their pass and ignores anything that is not a pass', async () => {
    vi.spyOn(EventsService, 'doorCode').mockResolvedValue({ code: CODE, window: 1, expires_in: 20 })
    const byPass = vi.spyOn(EventsService, 'checkInByPass').mockResolvedValue({ status: 'ok' })
    const v = mountView(EventDoorView)
    await flushPromises()
    await v.get('[data-testid="scan-pass"]').trigger('click')
    await flushPromises()
    ui.decode!(doorPayload(EVENT, CODE))
    await flushPromises()
    expect(byPass).not.toHaveBeenCalled()
    ui.decode!(passPayload(`${UID}.0123456789abcdef0123`))
    await flushPromises()
    expect(byPass).toHaveBeenCalledWith(EVENT, `${UID}.0123456789abcdef0123`)
    expect(v.get('[data-testid="last-scan"]').text()).toBe('Checked in')
    v.unmount()
  })
})
