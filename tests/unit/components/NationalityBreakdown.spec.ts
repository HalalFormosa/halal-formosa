import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import NationalityBreakdown from '@/components/offers/NationalityBreakdown.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (k: string) => k, locale: ref('en') }) }))

const rows = (data: object) =>
  mount(NationalityBreakdown, { props: { title: 'Claimed', data } as never })
    .findAll('li').map((li) => li.text().replace(/\s+/g, ' '))

describe('NationalityBreakdown', () => {
  it('lists named countries, then Other and Not stated', () => {
    const out = rows({ enough: true, groups: [{ code: 'ID', count: 16 }], other: 6, not_stated: 13 })
    expect(out).toHaveLength(3)
    expect(out[0]).toMatch(/Indonesia.*16/)
    expect(out[1]).toMatch(/offers\.report\.audienceOther.*6/)
    expect(out[2]).toMatch(/offers\.report\.audienceNotStated.*13/)
  })

  it('leaves out empty Other and Not stated rows', () => {
    expect(rows({ enough: true, groups: [{ code: 'ID', count: 8 }], other: 0, not_stated: 0 })).toHaveLength(1)
  })

  it('says there is not enough data when no country can be named', () => {
    const w = mount(NationalityBreakdown, { props: { title: 'Claimed', data: { enough: false, groups: [], other: 0, not_stated: 0 } } })
    expect(w.findAll('li')).toHaveLength(0)
    expect(w.text()).toContain('offers.report.audienceNotEnough')
  })
})
