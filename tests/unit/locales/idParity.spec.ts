import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Read from disk: imported locale files are compiled by the i18n build plugin.
const load = (name: string) => JSON.parse(readFileSync(`src/locales/${name}.json`, 'utf8'))

function flat(node: unknown, prefix = ''): Record<string, string> {
  if (node === null || typeof node !== 'object') return { [prefix.slice(0, -1)]: String(node) }
  return Object.assign({}, ...Object.entries(node).map(([k, v]) => flat(v, `${prefix}${k}.`)))
}

const english = flat(load('en'))
const indonesian = flat(load('id'))

describe('Bahasa Indonesia (id)', () => {
  it('has every English string', () => {
    expect(Object.keys(english).filter((k) => !(k in indonesian))).toEqual([])
  })

  it('keeps the same placeholders', () => {
    // Unique names: an English plural repeats a placeholder that Indonesian writes once.
    const names = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join()
    expect(Object.keys(english).filter((k) => k in indonesian && names(english[k]) !== names(indonesian[k]))).toEqual([])
  })
})
