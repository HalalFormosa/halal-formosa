import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const load = (l: string) => JSON.parse(readFileSync(join(__dirname, `../../src/locales/${l}.json`), 'utf8'))
const en = load('en')
const zh = load('zh')
const id = load('id')

type Tree = { [k: string]: string | Tree }
const flat = (o: Tree, prefix = ''): Record<string, string> =>
  Object.entries(o).reduce((acc, [k, v]) => (typeof v === 'string' ? { ...acc, [prefix + k]: v } : { ...acc, ...flat(v, prefix + k + '.') }), {} as Record<string, string>)
const placeholders = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',')

const E = flat((en as { discover: Tree }).discover)
const Z = flat((zh as { discover: Tree }).discover)
const I = flat((id as { discover: Tree }).discover)

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.(vue|ts)$/.test(n) ? [p] : []
  })
}

describe('discover strings', () => {
  it('zh and id have exactly the English keys', () => {
    expect(Object.keys(Z).sort()).toEqual(Object.keys(E).sort())
    expect(Object.keys(I).sort()).toEqual(Object.keys(E).sort())
  })

  it('placeholders match across languages', () => {
    for (const k of Object.keys(E)) {
      expect(placeholders(Z[k]), k + ' zh').toBe(placeholders(E[k]))
      expect(placeholders(I[k]), k + ' id').toBe(placeholders(E[k]))
    }
  })

  it('every discover.* key used in the app exists', () => {
    const used = new Set<string>()
    for (const f of sourceFiles(join(__dirname, '../../src'))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/['"]discover\.([a-zA-Z]+\.[a-zA-Z]+)['"]/g)) used.add(m[1])
    }
    expect(used.size).toBeGreaterThan(20)
    for (const k of used) expect(E[k], k).toBeTruthy()
  })
})
