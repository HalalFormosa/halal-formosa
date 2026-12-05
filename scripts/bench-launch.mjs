// Cold-launch benchmark: time from navigation start to the first painted Home
// text, on an emulated mid-range Android phone (390x844, CPU 4x slower).
//
//   npm run ionic:build -- --outDir <dir>      # the native (Capacitor) build
//   npm i --no-save playwright-core           # uses your installed Chrome
//   node scripts/bench-launch.mjs <label>=<dir>[,<label>=<dir>...] [runs=5] [langs=en,id]
//
// Several builds are measured in turns (run 1 of each, then run 2 of each, ...)
// so that whatever else the machine is doing hits them all alike.
// For each build, run and language it launches a brand-new profile twice:
//   first    - first launch ever (no V8 code cache yet)
//   relaunch - the app opened again (code cache warm, like an installed app)
// The network is not throttled: in the native app the bundle is a local file.
//
// Marks (ms after navigation start, medians printed at the end):
//   dcl      - DOMContentLoaded finished (main chunk downloaded and evaluated)
//   mount    - #app has content
//   home     - Home's prayer card title is painted with text in it (first Home paint)
//   js       - main-thread JavaScript time (compile + run, throttled) up to that paint
//   heapMB   - JavaScript heap in use at that paint
// `text` shows the first Home title seen, to prove there is no flash of English.
//
// Supabase writes (analytics, logs) are answered locally and never reach the
// live database; Home's reads do hit the live project (a few hundred KB per launch).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright-core'

const [, , buildsArg, runsArg = '5', langArg = 'en,id'] = process.argv
const BUILDS = buildsArg.split(',').map((s, i) => {
  const at = s.indexOf('=')
  return at > 0 ? { label: s.slice(0, at), dir: path.resolve(s.slice(at + 1)) } : { label: `build${i + 1}`, dir: path.resolve(s) }
})
const RUNS = Number(runsArg)
const LANGS = langArg.split(',')
const CPU_RATE = 4
const TIMEOUT = Number(process.env.TIMEOUT || 30000)

// ---------- static server with SPA fallback ----------
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain' }
async function serve(distDir) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    let f = path.join(distDir, p)
    if (!f.startsWith(distDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(distDir, 'index.html')
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
    fs.createReadStream(f).pipe(res)
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  return { server, origin: `http://localhost:${server.address().port}` }
}
for (const b of BUILDS) Object.assign(b, await serve(b.dir))

// ---------- in-page helpers ----------
const INIT = ({ lang }) => {
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
  if (lang && !localStorage.getItem('lang')) localStorage.setItem('lang', lang)
  // Block analytics / write traffic so benchmark runs never touch live data.
  const origFetch = window.fetch.bind(window)
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url
    const method = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase()
    if (url.includes('supabase.co') && method !== 'GET' && method !== 'HEAD') {
      const isRpc = url.includes('/rest/v1/rpc/')
      const isAuth = url.includes('/auth/v1/')
      const writeRpc = /log|impression|increment|track|record|insert|update|claim|award/i.test(url)
      if ((!isRpc && !isAuth) || writeRpc) {
        return Promise.resolve(new Response('[]', { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }
    }
    if (/vercel|onesignal|googletagmanager|google-analytics/.test(url)) return Promise.resolve(new Response('{}', { status: 200 }))
    return origFetch(input, init)
  }
  // Watch for launch milestones every frame.
  const out = {}
  window.__launch = out
  const tick = () => {
    const now = performance.now()
    if (out.mount == null) {
      const app = document.getElementById('app')
      if (app && app.childElementCount > 0) out.mount = now
    }
    if (out.home == null) {
      const el = document.querySelector('.prayer-hero-title')
      const txt = el && el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)
      if (txt && el.checkVisibility()) { out.home = now; out.text = txt }
    }
    if (out.home == null) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

async function launch(origin, dir, lang) {
  const ctx = await chromium.launchPersistentContext(dir, {
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    locale: 'en-US',
  })
  await ctx.addInitScript(INIT, { lang })
  const page = ctx.pages()[0] || await ctx.newPage()
  page.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 300)))
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
  await cdp.send('Performance.enable')
  await page.goto(origin + '/home', { waitUntil: 'commit' })
  const start = Date.now()
  let r = null
  while (Date.now() - start < TIMEOUT) {
    r = await page.evaluate(() => window.__launch && window.__launch.home != null ? window.__launch : null).catch(() => null)
    if (r) break
    await page.waitForTimeout(50)
  }
  // Main-thread JavaScript time (compile + run) so far: the CPU cost of booting.
  const { metrics } = await cdp.send('Performance.getMetrics')
  const js = (metrics.find(m => m.name === 'ScriptDuration')?.value ?? 0) * 1000
  const heap = (metrics.find(m => m.name === 'JSHeapUsedSize')?.value ?? 0) / 1048576
  const extra = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0]
    return { dcl: nav ? nav.domContentLoadedEventEnd : null }
  }).catch(() => ({}))
  await page.waitForTimeout(1500) // let the code cache be written before closing
  await ctx.close()
  return { ...(r || { timedOut: true }), ...extra, js, heap }
}

const results = []
const f = v => (v == null ? '    - ' : String(Math.round(v)).padStart(6))
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hflaunch-'))
let seq = 0
for (let run = 1; run <= RUNS; run++) {
  for (const lang of LANGS) {
    for (const b of BUILDS) {
      const dir = path.join(tmpRoot, `p${seq++}`)
      for (const scenario of ['first', 'relaunch']) {
        const r = await launch(b.origin, dir, lang)
        results.push({ label: b.label, lang, scenario, run, ...r })
        console.log(`${b.label.padEnd(10)} ${lang.padEnd(4)} ${scenario.padEnd(9)} #${run} dcl${f(r.dcl)} mount${f(r.mount)} home${f(r.home)} js${f(r.js)} heapMB ${r.heap.toFixed(1)}  "${r.text || ''}"${r.timedOut ? ' TIMEOUT' : ''}`)
      }
    }
  }
}

fs.writeFileSync(path.resolve(`bench-launch-${BUILDS.map(b => b.label).join('-')}.json`), JSON.stringify(results, null, 2))
const med = a => { const s = a.filter(v => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null }
console.log('\nMEDIANS')
for (const lang of LANGS) for (const scenario of ['first', 'relaunch']) for (const b of BUILDS) {
  const rs = results.filter(r => r.label === b.label && r.lang === lang && r.scenario === scenario)
  const m = k => { const v = med(rs.map(r => r[k])); return v == null ? '-' : Math.round(v) }
  console.log(`${b.label.padEnd(10)} ${lang.padEnd(4)} ${scenario.padEnd(9)} dcl ${m('dcl')}  mount ${m('mount')}  home ${m('home')}  js ${m('js')}  heapMB ${med(rs.map(r => r.heap))?.toFixed(1)}  (n=${rs.length})`)
}
for (const b of BUILDS) b.server.close()
fs.rmSync(tmpRoot, { recursive: true, force: true })
process.exit(0)
