import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { LATER_BLOCKS, pickPart } from '../../../scripts/vite-plugin-split-locales'

const localesDir = path.resolve('src/locales')
const readLocale = (file: string) => JSON.parse(fs.readFileSync(path.join(localesDir, file), 'utf8'))
const en = readLocale('en.json')

function resolveImport(from: string, spec: string): string | undefined {
    const base = spec.startsWith('@/') ? path.resolve('src', spec.slice(2))
        : spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : undefined
    if (!base) return
    return ['', '.ts', '.vue', '.js', '/index.ts'].map((ext) => path.normalize(base + ext))
        .find((f) => fs.existsSync(f) && fs.statSync(f).isFile())
}

/** Every file the first screen loads. Other pages wait for the later part (see the router guard). */
function launchFiles(): string[] {
    const otherPages = ['src/router/index.ts', 'src/views/search/SearchView.vue', 'src/views/explore/ExploreView.vue']
        .map((f) => path.resolve(f))
    otherPages.forEach((f) => expect(fs.existsSync(f), f).toBe(true))
    const queue = ['src/main.ts', 'src/App.vue', 'src/views/MainView.vue', 'src/views/home/HomeView.vue'].map((f) => path.resolve(f))
    const seen = new Set<string>()
    while (queue.length) {
        const file = queue.pop()!
        if (seen.has(file) || otherPages.includes(file) || !/\.(ts|vue|js)$/.test(file)) continue
        seen.add(file)
        const source = fs.readFileSync(file, 'utf8')
        for (const m of source.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm)) {
            const next = resolveImport(file, m[1])
            if (next) queue.push(next)
        }
    }
    return [...seen]
}

describe('splitting the language files', () => {
    it('puts every block of every language in exactly one part', () => {
        for (const file of fs.readdirSync(localesDir)) {
            const all = readLocale(file)
            const launch = pickPart(all, 'launch')
            const later = pickPart(all, 'later')
            expect(Object.keys(launch).filter((k) => k in later), file).toEqual([])
            expect({ ...launch, ...later }, file).toEqual(all)
        }
    })

    it('only lists blocks that exist', () => {
        expect(LATER_BLOCKS.filter((b) => !(b in en))).toEqual([])
    })

    it('never leaves out text that Home or the app shell uses', () => {
        const files = launchFiles()
        expect(files.length).toBeGreaterThan(100) // the walk really followed the imports
        const uses = new RegExp(`['"\`](${LATER_BLOCKS.join('|')})\\.[A-Za-z$]`, 'g')
        const found = files.flatMap((f) =>
            [...fs.readFileSync(f, 'utf8').matchAll(uses)].map((m) => `${path.relative('.', f)}: ${m[0]}`))
        expect(found, 'move these blocks out of LATER_BLOCKS').toEqual([])
    })
})
