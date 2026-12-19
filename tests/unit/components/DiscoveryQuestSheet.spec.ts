import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string, p?: Record<string, unknown>) => (p ? `${k}|${Object.values(p).join(',')}` : k) }) }))
const quest = vi.hoisted(() => ({ count: 4, hit: [3] as number[] }))
vi.mock('@/composables/useDiscoveryQuest', async () => {
  const { ref } = await import('vue')
  return { useDiscoveryQuest: () => ({ progress: ref({ countToday: quest.count, milestonesHit: quest.hit }), lastAward: ref(null) }) }
})
vi.mock('@/services/DiscoverService', () => ({ DISCOVERY_MILESTONES: [3, 6, 10] }))

import DiscoveryQuestSheet from '@/components/discover/DiscoveryQuestSheet.vue'
import DiscoveryQuestChip from '@/components/discover/DiscoveryQuestChip.vue'

const modal = { template: '<div><slot /></div>' }

describe('DiscoveryQuestSheet', () => {
  it('guests see the sign-in line and no step list', () => {
    const w = mount(DiscoveryQuestSheet, { props: { isOpen: true, guest: true }, global: { stubs: { IonModal: modal } } })
    expect(w.text()).toContain('discover.quest.guest')
    expect(w.find('.steps').exists()).toBe(false)
  })
  it('members see the three milestones with the reached one marked', () => {
    const w = mount(DiscoveryQuestSheet, { props: { isOpen: true }, global: { stubs: { IonModal: modal } } })
    expect(w.findAll('.steps li')).toHaveLength(3)
    expect(w.findAll('.steps li.done')).toHaveLength(1)
  })
})

describe('DiscoveryQuestChip', () => {
  it('shows how many more for the next milestone', () => {
    const w = mount(DiscoveryQuestChip)
    expect(w.text()).toContain('discover.quest.moreFor|2,5')
  })

  it('scrolled, it is a small pill with n/10', () => {
    const w = mount(DiscoveryQuestChip, { props: { compact: true } })
    expect(w.find('.quest-pill').text()).toContain('4/10')
    expect(w.find('.line').exists()).toBe(false)
  })

  it('at 10/10 the full chip becomes the completion card', () => {
    quest.count = 10; quest.hit = [3, 6, 10]
    const w = mount(DiscoveryQuestChip)
    expect(w.find('.quest-done').text()).toContain('discover.quest.complete|10')
    expect(w.text()).toContain('discover.quest.completeBody|20')
    quest.count = 4; quest.hit = [3]
  })
})
