import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// Read from disk: imported locale files are compiled by the i18n build plugin.
const load = (name: string) => JSON.parse(readFileSync(`src/locales/${name}.json`, 'utf8'))

function flat(node: unknown, prefix = ''): Record<string, string> {
  if (node === null || typeof node !== 'object') return { [prefix.slice(0, -1)]: String(node) }
  return Object.assign({}, ...Object.entries(node).map(([k, v]) => flat(v, `${prefix}${k}.`)))
}

const english = flat(load('en'))
const chinese = flat(load('zh'))

describe('Traditional Chinese (zh)', () => {
  it('has every English string', () => {
    expect(Object.keys(english).filter((k) => !(k in chinese))).toEqual([])
  })

  it('keeps the same placeholders', () => {
    // Unique names: an English plural repeats a placeholder that Chinese writes once.
    const names = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join()
    expect(Object.keys(english).filter((k) => k in chinese && names(english[k]) !== names(chinese[k]))).toEqual([])
  })

  it('has no common Simplified characters', () => {
    const simplified = /[订单内这个们时说还进关显发现实际应账户设认证类标项页图网络视频选择]/
    const hits = Object.entries(chinese).filter(([, v]) => simplified.test(v)).map(([k]) => k)
    expect(hits).toEqual([])
  })
})
