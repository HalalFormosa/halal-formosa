import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import OrganizerTermsCard from '@/components/events/OrganizerTermsCard.vue'
import CommunityManageView from '@/views/community/CommunityManageView.vue'
import EventDoorView from '@/views/community/EventDoorView.vue'
import { EventsService } from '@/services/EventsService'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('@ionic/vue', () => {
  const box = { template: '<div><slot /></div>' }
  return {
    IonPage: box, IonHeader: box, IonContent: box, IonRefresher: box, IonRefresherContent: box,
    IonSpinner: { template: '<i />' }, IonIcon: { template: '<i />' },
    IonButton: { props: ['disabled'], template: '<button type="button" :disabled="disabled"><slot /></button>' },
    onIonViewWillEnter: (cb: () => void) => { cb() },
    onIonViewWillLeave: vi.fn(),
    alertController: { create: vi.fn() },
    toastController: { create: vi.fn(async () => ({ present: vi.fn() })) },
  }
})
vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: 'e1', slug: 'ntu' } }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock('@/components/AppHeader.vue', () => ({ default: { template: '<header />' } }))
vi.mock('@/components/events/CommunityPostsManage.vue', () => ({ default: { template: '<div />' } }))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { rpc } }))

const render = async (component: unknown, props = {}) => {
  const v = mount(component as never, { props, global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] } })
  await flushPromises()
  return v
}

describe('organizer terms', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    rpc.mockReset()
    rpc.mockResolvedValue({ data: null, error: null })
  })

  it('needs the box ticked before it records the version that was shown', async () => {
    const v = await render(OrganizerTermsCard, { version: 3 })
    expect(v.get('[data-testid="terms-accept"]').attributes('disabled')).toBeDefined()
    await v.get('[data-testid="terms-checkbox"]').setValue(true)
    await v.get('[data-testid="terms-accept"]').trigger('click')
    await flushPromises()
    expect(rpc).toHaveBeenCalledWith('accept_organizer_terms', { p_version: 3 })
    expect(v.emitted('accepted')).toHaveLength(1)
  })

  it('stays open when the server refuses', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'terms_version_mismatch' } })
    const v = await render(OrganizerTermsCard, { version: 3 })
    await v.get('[data-testid="terms-checkbox"]').setValue(true)
    await v.get('[data-testid="terms-accept"]').trigger('click')
    await flushPromises()
    expect(v.emitted('accepted')).toBeUndefined()
  })

  it('asks only when the server says so, and not at all if the server cannot answer', async () => {
    rpc.mockResolvedValueOnce({ data: { version: 1, required: true }, error: null })
    expect(await EventsService.organizerTermsToAccept()).toBe(1)
    rpc.mockResolvedValueOnce({ data: { version: 1, required: false }, error: null })
    expect(await EventsService.organizerTermsToAccept()).toBeNull()
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'function does not exist' } })
    expect(await EventsService.organizerTermsToAccept()).toBeNull()
  })

  describe('manage page', () => {
    const page = () => {
      vi.spyOn(EventsService, 'getCommunity').mockResolvedValue({ id: 'c1', name: 'NTU', can_manage: true } as never)
      vi.spyOn(EventsService, 'getLimits').mockResolvedValue({ plan: 'free' } as never)
      vi.spyOn(EventsService, 'myCommunityEvents').mockResolvedValue([])
      vi.spyOn(EventsService, 'communityInsights').mockResolvedValue(null as never)
      vi.spyOn(EventsService, 'mySponsors').mockResolvedValue([])
      return render(CommunityManageView)
    }

    it('shows the terms first, then the page once accepted', async () => {
      vi.spyOn(EventsService, 'organizerTermsToAccept').mockResolvedValue(1)
      const v = await page()
      expect(v.find('[data-testid="organizer-terms"]').exists()).toBe(true)
      expect(v.find('[data-testid="new-event"]').exists()).toBe(false)
      await v.get('[data-testid="terms-checkbox"]').setValue(true)
      await v.get('[data-testid="terms-accept"]').trigger('click')
      await flushPromises()
      expect(v.find('[data-testid="organizer-terms"]').exists()).toBe(false)
      expect(v.find('[data-testid="new-event"]').exists()).toBe(true)
    })

    it('goes straight to the page when nothing is required', async () => {
      vi.spyOn(EventsService, 'organizerTermsToAccept').mockResolvedValue(null)
      expect((await page()).find('[data-testid="new-event"]').exists()).toBe(true)
    })
  })

  it('never blocks the door: walk-ins and scanning stay, only names wait', async () => {
    vi.spyOn(EventsService, 'organizerTermsToAccept').mockResolvedValue(1)
    vi.spyOn(EventsService, 'getEvent').mockResolvedValue(null as never)
    vi.spyOn(EventsService, 'doorCode').mockRejectedValue(new Error('door_closed'))
    const att = vi.spyOn(EventsService, 'getAttendance').mockResolvedValue({
      checked_in: 2, walkins: 0, brothers: 0, sisters: 0, other_or_unknown: 2, checked_in_privately: 2, names: [],
    })
    vi.spyOn(EventsService, 'getInsights').mockResolvedValue(null as never)
    const v = await render(EventDoorView)
    expect(v.find('[data-testid="walkin-plus"]').exists()).toBe(true)
    expect(v.find('[data-testid="scan-pass"]').exists()).toBe(true)
    expect(v.find('[data-testid="organizer-terms"]').exists()).toBe(true)
    att.mockClear()
    await v.get('[data-testid="terms-checkbox"]').setValue(true)
    await v.get('[data-testid="terms-accept"]').trigger('click')
    await flushPromises()
    expect(v.find('[data-testid="organizer-terms"]').exists()).toBe(false)
    expect(att).toHaveBeenCalled() // reloads, so the names appear
    v.unmount()
  })
})
