/**
 * Build-only Vite plugin: lets Rollup put each Ionic component and each icon
 * in the chunk that actually uses it.
 *
 * Why: `@ionic/vue` ships every Vue wrapper (IonDatetime, IonSelect, …) in ONE
 * module (dist/index.js), and `ionicons/icons` ships every icon in ONE module.
 * Rollup cannot split a module, and main.ts imports `@ionic/vue`, so every
 * component and every icon used ANYWHERE in the app (plus the Stencil code
 * behind it) ended up in the startup chunk, even if only a deep admin page
 * used it.
 *
 * What it does (production build only; dev server and vitest are untouched):
 *  - In app code, `import { IonDatetime, toastController } from '@ionic/vue'`
 *    becomes one import per name from a tiny virtual module. Each virtual module
 *    holds the exact wrapper statement copied from @ionic/vue's own dist file
 *    (same props, events, v-model wiring), plus the import of the Stencil
 *    component it registers.
 *  - `@ionic/vue` additionally exports its internal `defineContainer`,
 *    `defineOverlayContainer` and `createController`, so the virtual modules use
 *    the very same helpers (one copy, shared state intact).
 *  - `import { homeOutline } from 'ionicons/icons'` becomes one virtual module per
 *    icon holding the same data-URL string.
 *  - Anything the first screen (MainView + HomeView and their static imports)
 *    uses is NOT split: its virtual module just re-exports from `@ionic/vue` /
 *    `ionicons/icons`, so it stays in the startup chunk as before instead of
 *    becoming ~25 tiny chunks that launch would have to fetch anyway.
 *
 * Runtime code is the same code; only chunk boundaries move. Hand-written
 * components (IonApp, IonPage, IonTabs, IonRouterOutlet, IonIcon, …) and every
 * other export stay in `@ionic/vue` as before.
 *
 * If a future @ionic/vue release changes its dist layout so a wrapper can't be
 * found, the build fails loudly instead of silently shipping something else.
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import type { Plugin } from 'vite'

const COMPONENT_PREFIX = 'virtual:hf-ionic/'
const ICON_PREFIX = 'virtual:hf-ionicon/'
const IONIC_EXPORT_HELPERS =
    '\nexport { defineContainer as __hfDefineContainer, defineOverlayContainer as __hfDefineOverlayContainer, createController as __hfCreateController };\n'

type Wrapper = { code: string }

const HELPER_ALIASES: Record<string, string> = {
    defineContainer: '__hfDefineContainer',
    defineOverlayContainer: '__hfDefineOverlayContainer',
    createController: '__hfCreateController',
}

/** Read the statement that starts at `start` up to its closing `);` (paren depth 0). */
function readStatement(src: string, start: number): string {
    let depth = 0
    let quote: string | null = null
    for (let i = src.indexOf('(', start); i < src.length; i++) {
        const ch = src[i]
        if (quote) {
            if (ch === '\\') i++
            else if (ch === quote) quote = null
            continue
        }
        if (ch === "'" || ch === '"' || ch === '`') quote = ch
        else if (ch === '(') depth++
        else if (ch === ')' && --depth === 0) {
            const end = src.indexOf(';', i)
            return src.slice(start, end + 1)
        }
    }
    throw new Error('[split-ionic] unterminated statement at ' + start)
}

function parseIonicVue(file: string): Map<string, Wrapper> {
    const src = fs.readFileSync(file, 'utf8')

    // local binding -> `import { x as local } from '…';`
    const imports = new Map<string, string>()
    const importRe = /^import \{ defineCustomElement(?: as (\S+))? \} from '([^']+)';$/gm
    for (const m of src.matchAll(importRe)) {
        const local = m[1] ?? 'defineCustomElement'
        imports.set(local, `import { defineCustomElement as ${local} } from '${m[2]}';`)
    }
    const coreLine = src.match(/^import \{([^}]*)\} from '@ionic\/core\/components';$/m)
    if (coreLine) {
        for (const part of coreLine[1].split(',')) {
            const [orig, local] = part.trim().split(/\s+as\s+/)
            if (local && /Controller\$1$/.test(local)) {
                imports.set(local, `import { ${orig} as ${local} } from '@ionic/core/components';`)
            }
        }
    }

    const wrappers = new Map<string, Wrapper>()
    const stmtRe = /^const (\w+) = \/\*@__PURE__\*\/ (defineContainer|defineOverlayContainer|createController)\(/gm
    for (const m of src.matchAll(stmtRe)) {
        const [, name, helper] = m
        const stmt = readStatement(src, m.index!)
        const needed = new Set<string>()
        for (const id of stmt.match(/\bdefineCustomElement(?:\$\w+)?|\b\w+Controller\$1\b/g) ?? []) needed.add(id)
        const lines: string[] = [`import { ${HELPER_ALIASES[helper]} as ${helper} } from '@ionic/vue';`]
        for (const id of needed) {
            const line = imports.get(id)
            if (!line) throw new Error(`[split-ionic] ${name}: no import found for ${id}`)
            lines.push(line)
        }
        lines.push('export ' + stmt)
        wrappers.set(name, { code: lines.join('\n') + '\n' })
    }
    if (wrappers.size < 60 || !wrappers.has('IonDatetime') || !wrappers.has('toastController')) {
        throw new Error(`[split-ionic] @ionic/vue layout changed (found ${wrappers.size} wrappers); update scripts/vite-plugin-split-ionic.ts`)
    }
    return wrappers
}

function parseIcons(file: string): Map<string, string> {
    const icons = new Map<string, string>()
    const src = fs.readFileSync(file, 'utf8')
    for (const m of src.matchAll(/^export const (\w+) = ("[^"\n]*");?\r?$/gm)) icons.set(m[1], m[2])
    if (icons.size < 1000) throw new Error(`[split-ionic] ionicons/icons layout changed (found ${icons.size} icons)`)
    return icons
}

/** Rewrite `import { a, b as c } from '<source>'` statements; returns null when nothing changed. */
function rewriteImports(
    code: string,
    source: string,
    canSplit: (name: string) => boolean,
    virtualId: (name: string) => string,
): string | null {
    // Escape every regex metacharacter in the module name (".", "/", "\" and the rest)
    const escaped = source.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
    const re = new RegExp(String.raw`import\s*\{([^}]*)\}\s*from\s*(['"])` + escaped + String.raw`\2;?`, 'g')
    let changed = false
    const out = code.replace(re, (whole, list: string) => {
        const keep: string[] = []
        const split: string[] = []
        for (const raw of list.split(',')) {
            const spec = raw.trim()
            if (!spec) continue
            const [imported, local] = spec.split(/\s+as\s+/)
            if (canSplit(imported)) split.push(`import { ${imported} as ${local ?? imported} } from '${virtualId(imported)}';`)
            else keep.push(spec)
        }
        if (!split.length) return whole
        changed = true
        // Same number of lines as the original statement, so the code below it
        // does not move and `map: null` (keep the incoming source map) stays correct.
        const newlines = '\n'.repeat((whole.match(/\n/g) ?? []).length)
        return (keep.length ? `import { ${keep.join(', ')} } from '${source}';` : '') + split.join('') + newlines
    })
    return changed ? out : null
}

// The first screen at launch: tab bar + Home. Both are always loaded on start-up.
const FIRST_SCREEN_ROOTS = ['src/views/MainView.vue', 'src/views/home/HomeView.vue']

/**
 * Names of Ionic exports and icons that the first screen's static import graph
 * (inside src/) uses. Those stay in the shared `@ionic/vue` / `ionicons/icons`
 * module, i.e. in the startup chunk exactly as before. Splitting them would only
 * turn them into ~25 tiny chunks that launch has to fetch anyway.
 *
 * A plain regex scan of import statements: over-counting only keeps something in
 * the startup chunk (the old behaviour); under-counting only adds a small chunk.
 * Neither changes what runs.
 */
function scanFirstScreen(root: string): { ionic: Set<string>; icons: Set<string> } {
    const ionic = new Set<string>()
    const iconNames = new Set<string>()
    const seen = new Set<string>()
    const resolveLocal = (from: string, spec: string): string | null => {
        let base: string
        if (spec.startsWith('@/')) base = path.join(root, 'src', spec.slice(2))
        else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec)
        else return null
        for (const cand of [base, base + '.ts', base + '.vue', base + '.js', path.join(base, 'index.ts')]) {
            if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
        }
        return null
    }
    const stack = FIRST_SCREEN_ROOTS.map((r) => path.join(root, r))
    while (stack.length) {
        const file = stack.pop()!
        if (seen.has(file)) continue
        seen.add(file)
        const src = fs.readFileSync(file, 'utf8')
        // static imports only: `import x from '…'`, `import { a } from '…'`, `import '…'`
        for (const m of src.matchAll(/^\s*import\s+(type\s+)?([^'"`;]*?)\s*from\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]/gm)) {
            const spec = m[3] ?? m[4]
            if (m[1]) continue // `import type …`
            if (spec === '@ionic/vue' || spec === 'ionicons/icons') {
                const names = (m[2].match(/\{([^}]*)\}/)?.[1] ?? '').split(',')
                for (const raw of names) {
                    const name = raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0]
                    if (name && !raw.trim().startsWith('type ')) (spec === '@ionic/vue' ? ionic : iconNames).add(name)
                }
                continue
            }
            const next = resolveLocal(file, spec)
            if (next && /\.(vue|ts|js)$/.test(next)) stack.push(next)
        }
    }
    if (seen.size < FIRST_SCREEN_ROOTS.length || !ionic.size) {
        throw new Error('[split-ionic] could not scan the first-screen files ' + FIRST_SCREEN_ROOTS.join(', '))
    }
    return { ionic, icons: iconNames }
}

export default function splitIonic(): Plugin {
    let wrappers: Map<string, Wrapper>
    let icons: Map<string, string>
    let ionicVueFile: string
    let firstScreen: { ionic: Set<string>; icons: Set<string> }

    return {
        name: 'hf-split-ionic',
        apply: 'build',
        enforce: 'post',
        configResolved(config) {
            const require = createRequire(path.join(config.root, 'package.json'))
            ionicVueFile = require.resolve('@ionic/vue').replace(/\\/g, '/')
            wrappers = parseIonicVue(ionicVueFile)
            const iconsDir = path.dirname(require.resolve('ionicons/package.json'))
            icons = parseIcons(path.join(iconsDir, 'icons', 'index.mjs'))
            firstScreen = scanFirstScreen(config.root)
        },
        resolveId(id) {
            if (id.startsWith(COMPONENT_PREFIX) || id.startsWith(ICON_PREFIX)) return '\0' + id
            return null
        },
        load(id) {
            if (id.startsWith('\0' + COMPONENT_PREFIX)) {
                const name = id.slice(COMPONENT_PREFIX.length + 1)
                if (firstScreen.ionic.has(name)) return `export { ${name} } from '@ionic/vue';\n`
                return wrappers.get(name)!.code
            }
            if (id.startsWith('\0' + ICON_PREFIX)) {
                const name = id.slice(ICON_PREFIX.length + 1)
                if (firstScreen.icons.has(name)) return `export { ${name} } from 'ionicons/icons';\n`
                return `export const ${name} = ${icons.get(name)};\n`
            }
            return null
        },
        transform(code, id) {
            const file = id.split('?')[0].replace(/\\/g, '/')
            if (file === ionicVueFile) return { code: code + IONIC_EXPORT_HELPERS, map: null }
            if (id.startsWith('\0') || file.includes('/node_modules/')) return null
            if (!/\.(vue|ts|js|mjs|tsx)$/.test(file)) return null
            let out = code
            if (out.includes('@ionic/vue')) {
                out = rewriteImports(out, '@ionic/vue', (n) => wrappers.has(n), (n) => COMPONENT_PREFIX + n) ?? out
            }
            if (out.includes('ionicons/icons')) {
                out = rewriteImports(out, 'ionicons/icons', (n) => icons.has(n), (n) => ICON_PREFIX + n) ?? out
            }
            return out === code ? null : { code: out, map: null }
        },
    }
}
