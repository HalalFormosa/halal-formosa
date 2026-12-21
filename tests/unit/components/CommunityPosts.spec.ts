import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en.json'
import CommunityPostsRow from '@/components/events/CommunityPostsRow.vue'
import CommunityPostsManage from '@/components/events/CommunityPostsManage.vue'
import { EventsService } from '@/services/EventsService'

const showError = vi.hoisted(() => vi.fn())
const toast = vi.hoisted(() => vi.fn())
vi.mock('@ionic/vue', () => ({
  IonIcon: { template: '<i />' },
  IonButton: { props: ['disabled'], template: '<button :disabled="disabled" v-bind="$attrs"><slot /></button>' },
  IonInput: { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" v-bind="$attrs" @input="$emit(\'update:modelValue\', $event.target.value)" />' },
}))
vi.mock('@/plugins/supabaseClient', () => ({ supabase: { storage: { from: () => ({ getPublicUrl: (p: string) => ({ data: { publicUrl: `https://cdn/${p}` } }) }) } } }))
vi.mock('@/composables/useEventsUi', () => ({ useEventsUi: () => ({ showError, toast }) }))

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })
const post = (o: object) => ({ id: 'p1', community_id: 'c1', platform: 'instagram', url: 'https://instagram.com/p/abc', caption: 'Friday prayer', thumb_path: null, created_at: '2026-12-17', ...o })

describe('community posts on the community page', () => {
  it('shows each post as a card that opens the link', async () => {
    vi.spyOn(EventsService, 'listPosts').mockResolvedValue([post({}), post({ id: 'p2', platform: 'facebook', url: 'https://facebook.com/x/posts/1', caption: null, thumb_path: 'c1/post-1.jpg' })] as never)
    const w = mount(CommunityPostsRow, { props: { communityId: 'c1' }, global: { plugins: [i18n()] } })
    await flushPromises()
    const cards = w.findAll('a.post')
    expect(cards).toHaveLength(2)
    expect(cards[0].attributes('href')).toBe('https://instagram.com/p/abc')
    expect(cards[0].text()).toContain('Friday prayer')
    expect(cards[1].find('img').attributes('src')).toBe('https://cdn/c1/post-1.jpg')
  })

  it('stays hidden with no posts or when loading fails', async () => {
    const spy = vi.spyOn(EventsService, 'listPosts').mockResolvedValue([])
    const w = mount(CommunityPostsRow, { props: { communityId: 'c1' }, global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="community-posts"]').exists()).toBe(false)
    spy.mockRejectedValue(new Error('offline'))
    const w2 = mount(CommunityPostsRow, { props: { communityId: 'c2' }, global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w2.find('[data-testid="community-posts"]').exists()).toBe(false)
  })
})

describe('organizer adds and removes posts', () => {
  beforeEach(() => { showError.mockReset(); toast.mockReset() })

  it('adds a pasted link and reloads', async () => {
    const list = vi.spyOn(EventsService, 'listPosts').mockResolvedValue([])
    list.mockClear()
    const add = vi.spyOn(EventsService, 'addPost').mockResolvedValue('new')
    const w = mount(CommunityPostsManage, { props: { communityId: 'c1' }, global: { plugins: [i18n()] } })
    await flushPromises()
    await w.find('[data-testid="post-url"]').setValue('https://instagram.com/p/abc')
    await w.find('[data-testid="post-caption"]').setValue('Hello')
    await w.find('[data-testid="post-add"]').trigger('click')
    await flushPromises()
    expect(add).toHaveBeenCalledWith('c1', 'https://instagram.com/p/abc', 'Hello', null)
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('shows the server error when the link is refused', async () => {
    vi.spyOn(EventsService, 'listPosts').mockResolvedValue([])
    const err = new Error('invalid_post_url')
    vi.spyOn(EventsService, 'addPost').mockRejectedValue(err)
    const w = mount(CommunityPostsManage, { props: { communityId: 'c1' }, global: { plugins: [i18n()] } })
    await flushPromises()
    await w.find('[data-testid="post-url"]').setValue('https://example.com/x')
    await w.find('[data-testid="post-add"]').trigger('click')
    await flushPromises()
    expect(showError).toHaveBeenCalledWith(err)
  })

  it('removes a post, and hides the form at 4 posts', async () => {
    const four = [1, 2, 3, 4].map((n) => post({ id: `p${n}` }))
    vi.spyOn(EventsService, 'listPosts').mockResolvedValue(four as never)
    const del = vi.spyOn(EventsService, 'deletePost').mockResolvedValue()
    const w = mount(CommunityPostsManage, { props: { communityId: 'c1' }, global: { plugins: [i18n()] } })
    await flushPromises()
    expect(w.find('[data-testid="post-add"]').exists()).toBe(false)
    await w.find('[data-testid="remove-post-p2"]').trigger('click')
    await flushPromises()
    expect(del).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }))
  })
})
