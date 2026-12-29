/**
 * Vite plugin: serves every src/locales/<code>.json as two modules, so launch
 * only reads the text the first screen can show.
 *
 *   virtual:locale/<code>.launch.json  every top-level block not listed in LATER_BLOCKS
 *   virtual:locale/<code>.later.json   the blocks in LATER_BLOCKS
 *   virtual:locale/loaders             one dynamic import per language for each part
 *
 * The files on disk stay whole: translators, tests and scripts see one JSON per
 * language. src/i18n.ts puts the parts together at runtime.
 *
 * A block belongs in LATER_BLOCKS only if Home and the app shell never show it.
 * tests/unit/scripts/splitLocales.spec.ts walks their imports and fails if one does.
 * A new block that is not listed simply loads at launch, which is always safe.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

export const LATER_BLOCKS: readonly string[] = [
    'addPlace', 'addProduct', 'admin', 'adminPages', 'analytics', 'business', 'credits', 'guestScan',
    'languageNames', 'legal', 'marketplace', 'master', 'merchant', 'merchantApplications', 'newsAdmin',
    'notifications', 'offers', 'points', 'qibla', 'referral', 'review', 'savedItems', 'savedLocations',
    'settings', 'updatePassword',
]

export type LocalePart = 'launch' | 'later'

export function pickPart(messages: Record<string, unknown>, part: LocalePart): Record<string, unknown> {
    return Object.fromEntries(
        Object.entries(messages).filter(([block]) => LATER_BLOCKS.includes(block) === (part === 'later')),
    )
}

const PREFIX = 'virtual:locale/'
const LOADERS = '\0virtual:locale/loaders'
const PART_FILE = /^(.+)\.(launch|later)\.json$/

export default function splitLocales(): Plugin {
    let dir = path.resolve('src/locales')
    return {
        name: 'hf-split-locales',
        enforce: 'pre',
        configResolved(config) {
            dir = path.resolve(config.root, 'src/locales')
        },
        resolveId(id) {
            if (!id.startsWith(PREFIX)) return
            const name = id.slice(PREFIX.length)
            if (name === 'loaders') return LOADERS
            // A path inside src/locales, so the vue-i18n plugin compiles it like the real files.
            if (PART_FILE.test(name)) return path.join(dir, name).replace(/\\/g, '/')
        },
        load(id) {
            if (id === LOADERS) {
                const codes = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()
                const map = (part: LocalePart, list: string[]) =>
                    `{${list.map((c) => `${JSON.stringify(c)}: () => import(${JSON.stringify(`${PREFIX}${c}.${part}.json`)})`).join(', ')}}`
                // English's launch part is in the startup bundle.
                return `export const launchLoaders = ${map('launch', codes.filter((c) => c !== 'en'))}\n`
                    + `export const laterLoaders = ${map('later', codes)}\n`
            }
            const file = id.split('?')[0]
            if (path.posix.dirname(file) !== dir.replace(/\\/g, '/')) return
            const m = PART_FILE.exec(path.posix.basename(file))
            if (!m) return
            const source = path.join(dir, `${m[1]}.json`)
            this.addWatchFile(source)
            return JSON.stringify(pickPart(JSON.parse(fs.readFileSync(source, 'utf8')), m[2] as LocalePart))
        },
    }
}
