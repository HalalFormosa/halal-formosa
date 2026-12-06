import { describe, it, expect, beforeEach } from 'vitest'
import { loadNavAvatar, saveNavAvatar, buildNavAvatar, navAvatarPreview, NAV_AVATAR_IDS } from '@/utils/navAvatars'

describe('navAvatars', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to the arrow and ignores unknown saved values', () => {
    expect(loadNavAvatar()).toBe('arrow')
    localStorage.setItem('hf_nav_avatar', 'spaceship')
    expect(loadNavAvatar()).toBe('arrow')
  })

  it('remembers the chosen icon', () => {
    saveNavAvatar('scooter')
    expect(loadNavAvatar()).toBe('scooter')
  })

  it('builds every icon with a rotating body inside a centred inner element', () => {
    for (const id of NAV_AVATAR_IDS) {
      const { el, inner, body } = buildNavAvatar(id)
      expect(el.classList.contains(`nav-avatar-${id}`)).toBe(true)
      expect(inner.parentElement).toBe(el)
      expect(body.parentElement).toBe(inner)
      expect(body.querySelector('svg')).not.toBeNull()
      expect(navAvatarPreview(id)).toMatch(/^<svg /)
    }
  })

  it('keeps the glyph of badge icons upright, outside the rotating body', () => {
    const { inner, body } = buildNavAvatar('walk')
    expect(inner.querySelector('.nav-avatar-badge')).not.toBeNull()
    expect(body.querySelector('circle')).toBeNull()
  })
})
