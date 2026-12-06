import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const dir = join(process.cwd(), 'src', 'locales')
const files = readdirSync(dir).filter((f) => f.endsWith('.json'))

const TOUR_KEYS = [
    'stepLabel', 'next', 'skip', 'gotIt',
    'homeTitle', 'homeBody', 'photoTitle', 'photoBody',
    'verdictTitle', 'verdictHalal', 'verdictMuslimFriendly', 'verdictSyubhah', 'verdictHaram',
]

describe('first-scan tour strings', () => {
    it('covers all 16 locales', () => {
        expect(files).toHaveLength(16)
    })

    for (const file of files) {
        it(`${file} has every tour string and the replay row`, () => {
            const json = JSON.parse(readFileSync(join(dir, file), 'utf8'))
            for (const key of TOUR_KEYS) {
                expect(typeof json.tour?.[key], `${file} tour.${key}`).toBe('string')
                expect(json.tour[key].length).toBeGreaterThan(0)
            }
            expect(json.tour.stepLabel).toContain('{n}')
            expect(typeof json.settings?.replayTour).toBe('string')
        })
    }
})
