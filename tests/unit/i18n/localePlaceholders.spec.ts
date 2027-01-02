import { describe, it, expect } from 'vitest'

/**
 * Machine translation renamed or wrapped placeholders ({count} became {bilang}
 * or a <span>), so people saw missing values or raw markup.
 */
const files = import.meta.glob('../../../src/locales/*.json', { eager: true }) as Record<
  string,
  { default: Record<string, unknown> }
>

function flatten(node: unknown, prefix = '', out: Record<string, string> = {}) {
  if (typeof node === 'string') out[prefix] = node
  else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) flatten(value, prefix ? `${prefix}.${key}` : key, out)
  }
  return out
}

const locales = Object.entries(files).map(([path, mod]) => ({
  name: path.split('/').pop()!.replace('.json', ''),
  messages: flatten(mod.default),
}))
const english = locales.find(l => l.name === 'en')!.messages
const placeholders = (s: string) => [...new Set(s.match(/\{\s*[^{}'"]+\s*\}/g) ?? [])].map(p => p.replace(/\s/g, '')).sort()

describe.each(locales.filter(l => l.name !== 'en'))('$name placeholders', ({ messages }) => {
  it('uses the same placeholders as English, with no stray markup', () => {
    const broken = Object.entries(messages)
      .filter(([key, value]) => key in english && (
        placeholders(value).join() !== placeholders(english[key]).join() ||
        (value.includes('<span') && !english[key].includes('<span'))
      ))
      .map(([key, value]) => `${key}: ${value}`)
    expect(broken).toEqual([])
  })
})
