import { describe, it, expect } from 'vitest'
import en from '@/locales/en.json'
import zh from '@/locales/zh.json'
import id from '@/locales/id.json'

function leaves(o: Record<string, unknown>, p = '', out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') leaves(v as Record<string, unknown>, `${p}${k}.`, out)
    else out[p + k] = String(v)
  }
  return out
}
const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) || []).sort().join(',')
const base = leaves(en.events)

describe.each([['zh', zh], ['id', id]] as const)('events strings in %s', (_name, loc) => {
  const mine = leaves((loc as { events: Record<string, unknown> }).events)
  it('has every English key and nothing extra', () => {
    expect(Object.keys(mine).sort()).toEqual(Object.keys(base).sort())
  })
  it('keeps the same {placeholders} as English', () => {
    for (const k of Object.keys(base)) expect(ph(mine[k]), k).toBe(ph(base[k]))
  })
})
