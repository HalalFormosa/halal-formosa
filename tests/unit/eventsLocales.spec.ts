import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// read the raw files: the i18n plugin turns imported JSON into compiled message objects
const load = (l: string) => JSON.parse(readFileSync(resolve(__dirname, `../../src/locales/${l}.json`), 'utf8'))
const en = load('en')
const zh = load('zh')
const id = load('id')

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
