import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = join(process.cwd(), 'src', 'locales')
const files = readdirSync(dir).filter((f) => f.endsWith('.json'))

// Every guestScan.* key the app uses (grep src for "guestScan.").
const KEYS = ['notice', 'perDay', 'signInTitle', 'signInButton', 'limitReached']

describe('guest scan strings', () => {
    it('covers all 16 locales', () => {
        expect(files).toHaveLength(16)
    })

    for (const file of files) {
        it(`${file} has every guestScan string`, () => {
            const json = JSON.parse(readFileSync(join(dir, file), 'utf8'))
            for (const key of KEYS) {
                expect(typeof json.guestScan?.[key], `${file} guestScan.${key}`).toBe('string')
                expect(json.guestScan[key].trim().length).toBeGreaterThan(0)
            }
            expect(json.guestScan.notice).toContain('{guest}')
            expect(json.guestScan.notice).toContain('{free}')
            expect(json.guestScan.perDay).toContain('{n}')
            // at most two forms (singular | plural), each with the number
            const forms = json.guestScan.perDay.split('|')
            expect(forms.length).toBeLessThanOrEqual(2)
            for (const f of forms) expect(f).toContain('{n}')
            for (const key of KEYS) expect(json.guestScan[key].toLowerCase()).not.toContain('certif')
        })
    }

    it('the code uses no guestScan key that is missing from en.json', () => {
        const en = JSON.parse(readFileSync(join(dir, 'en.json'), 'utf8'))
        const used = new Set<string>()
        const walk = (d: string) => {
            for (const e of readdirSync(d, { withFileTypes: true })) {
                const p = join(d, e.name)
                if (e.isDirectory()) walk(p)
                else if (/\.(vue|ts)$/.test(e.name)) {
                    for (const m of readFileSync(p, 'utf8').matchAll(/['"`]guestScan\.([a-zA-Z]+)['"`]/g)) used.add(m[1])
                }
            }
        }
        walk(join(process.cwd(), 'src'))
        expect(used.size).toBeGreaterThan(0)
        for (const k of used) expect(typeof en.guestScan?.[k], `guestScan.${k}`).toBe('string')
    })
})
