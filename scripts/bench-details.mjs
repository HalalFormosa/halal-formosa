// Detail-page open benchmark: tap a card, time until the detail page shows the
// name, the photo, the main content, and until its own requests are done.
//
//   npx vite build --mode production --outDir <dir>
//   npm i --no-save playwright-core           # uses your installed Chrome
//   node scripts/bench-details.mjs <dir> <label> [runs=3] [profiles=none,slow4g] [scenarios=place,product,coldPlace]
//
// Scenarios
//   place      Explore tab, wait for the cards, tap the first card's "Details".
//   product    Search tab, wait for the product list, tap the first product.
//   coldPlace  App launched straight onto /place/<id> (deep link, no hand-off).
//
// Emulates a mid-range Android phone (390x844, CPU 4x slower) in Taipei; the
// network profile is applied just before the tap, so only the detail page's own
// traffic is throttled. Supabase writes (analytics, view logs) are answered
// locally and never reach the live database; reads hit the live project.
// After timing, the page is scrolled to the bottom so sections that load on
// scroll run too; `reqAfterScroll` counts those extra reads.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

let chromium
try {
  ;({ chromium } = await import('playwright-core'))
} catch {
  // Optional: point at a playwright-core installed elsewhere (keeps the app's node_modules untouched).
  const p = process.env.PLAYWRIGHT_CORE_DIR
  if (!p) throw new Error('playwright-core not found: npm i --no-save playwright-core, or set PLAYWRIGHT_CORE_DIR')
  ;({ chromium } = await import(new URL('file:///' + path.resolve(p, 'index.mjs').replace(/\\/g, '/')).href))
}

const [, , distDirArg, label = 'run', runsArg = '3', profArg = 'none,slow4g', scenArg = 'place,product,coldPlace'] = process.argv
const distDir = path.resolve(distDirArg)
const RUNS = Number(runsArg)
const PROFILES = {
  none: null,
  slow4g: { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8 },   // Lighthouse "Slow 4G"
  '3g': { latency: 400, down: 700e3 / 8, up: 400e3 / 8 },
}
const profiles = profArg.split(',')
const scenarios = scenArg.split(',')
const CPU_RATE = 4
const TAIPEI = { latitude: 25.0418, longitude: 121.5437 }
const TIMEOUT = 30000

// ---------- static server with SPA fallback ----------
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain' }
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let f = path.join(distDir, p)
  if (!f.startsWith(path.resolve(distDir)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { if (process.env.BENCH_DEBUG) console.log('MISS', p); f = path.join(distDir, 'index.html') }
  // Hashed assets are cacheable, like a real deployment, so the warm-up below sticks.
  const cache = p.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': cache })
  fs.createReadStream(f).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const ORIGIN = `http://localhost:${server.address().port}`
// The native app ships its JS/CSS inside the app, so opening a detail page never downloads its
// code over the network. Warm every (modern) chunk into the HTTP cache before throttling, so the
// throttled network only carries what a phone would really fetch: data and photos.
const ASSET_URLS = fs.readdirSync(path.join(distDir, 'assets'))
  .filter(n => /\.(js|css)$/.test(n) && !n.includes('-legacy'))
  .map(n => '/assets/' + n)
async function warmAssets(page) {
  await page.evaluate(async (urls) => {
    for (let i = 0; i < urls.length; i += 24) {
      await Promise.all(urls.slice(i, i + 24).map(u => fetch(u).then(r => r.arrayBuffer()).catch(() => null)))
    }
  }, ASSET_URLS)
}

// ---------- in-page helpers ----------
const INIT = () => {
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
  performance.setResourceTimingBufferSize(20000) // the asset warm-up alone is ~300 entries
  // Block write traffic so benchmark runs never touch live data.
  const origFetch = window.fetch.bind(window)
  window.__blocked = []
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url
    const method = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase()
    if (url.includes('supabase.co') && method !== 'GET' && method !== 'HEAD') {
      const isRpc = url.includes('/rest/v1/rpc/')
      const isAuth = url.includes('/auth/v1/')
      const writeRpc = /log|impression|increment|track|record|insert|update|claim|award|check_in/i.test(url)
      if ((!isRpc && !isAuth) || writeRpc) {
        window.__blocked.push({ t: performance.now(), what: method + ' ' + url.split('?')[0] })
        return Promise.resolve(new Response('[]', { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }
    }
    if (/vercel|onesignal|googletagmanager|google-analytics/.test(url)) return Promise.resolve(new Response('{}', { status: 200 }))
    return origFetch(input, init)
  }

  // Watch the detail page's milestones every frame, from t0.
  window.__watchDetail = (t0, kind) => {
    const out = { t0 }
    window.__detail = out
    const visible = el => !!el && (el.checkVisibility ? el.checkVisibility() : !!el.offsetParent)
    const loaded = img => visible(img) && img.complete && img.naturalWidth > 0
    const heroSel = kind === 'product' ? '.product-swiper img' : '.place-swiper img'
    const mainSel = kind === 'product' ? '.ingredients-card' : '.address-map-card'
    const tick = () => {
      const now = performance.now() - t0
      const title = [...document.querySelectorAll('h2.product-title')].find(h => visible(h) && h.textContent.trim())
      if (out.name == null && title) out.name = now
      if (out.photoFull == null && [...document.querySelectorAll(heroSel)].some(loaded)) out.photoFull = now
      if (out.photo == null && (out.photoFull != null || [...document.querySelectorAll('.hero-thumb')].some(loaded))) out.photo = now
      if (out.main == null) {
        const m = [...document.querySelectorAll(mainSel)].find(visible)
        if (m) out.main = now
      }
      if (out.name == null || out.photo == null || out.photoFull == null || out.main == null) {
        if (now < 30000) requestAnimationFrame(tick)
      }
    }
    requestAnimationFrame(tick)
  }

  // Supabase reads started after t0: count and when the last one finished.
  window.__reads = (t0) => {
    const rs = performance.getEntriesByType('resource').filter(e => e.startTime >= t0 && /supabase\.co\/(rest|auth)\//.test(e.name))
    return { n: rs.length, lastEnd: rs.length ? Math.max(...rs.map(e => e.responseEnd)) - t0 : null, names: rs.map(e => e.name.split('?')[0].replace(/^.*\/(rest|auth)\/v1\//, '')) }
  }
}

async function newContext(userDataDir) {
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chrome',
    headless: true,
    args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
    geolocation: TAIPEI,
    permissions: ['geolocation'],
    locale: 'en-US',
  })
  await ctx.addInitScript(INIT)
  return ctx
}

async function throttle(cdp, prof) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
  if (!prof) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  else await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: prof.latency, downloadThroughput: prof.down, uploadThroughput: prof.up })
}
async function unthrottle(cdp) {
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
}

function attachLogs(page) {
  page.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 300)))
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)) })
}

// Wait for name, photo (card thumbnail or full), full-size photo and main content, then for the
// detail page's reads to go quiet (2.5 s).
async function waitDone(page, t0) {
  const start = Date.now()
  while (Date.now() - start < TIMEOUT) {
    const d = await page.evaluate(() => window.__detail || {}).catch(() => ({}))
    if (d.name != null && d.photo != null && d.photoFull != null && d.main != null) break
    await page.waitForTimeout(100)
  }
  let last = null, quietSince = Date.now()
  while (Date.now() - start < TIMEOUT) {
    const r = await page.evaluate((t0) => window.__reads(t0), t0)
    const pending = await page.evaluate(() => performance.getEntriesByType('resource').length)
    const sig = r.n + ':' + pending
    if (sig !== last) { last = sig; quietSince = Date.now() }
    if (Date.now() - quietSince > 2500) return { ok: true, reads: r }
    await page.waitForTimeout(100)
  }
  return { ok: false, reads: await page.evaluate((t0) => window.__reads(t0), t0) }
}

async function scrollToBottomAndCount(page, cdp, t0, before) {
  await unthrottle(cdp)
  for (let i = 0; i < 12; i++) {
    await page.evaluate(async () => {
      const title = [...document.querySelectorAll('h2.product-title')].find(h => h.checkVisibility())
      const c = title && title.closest('ion-content')
      if (c) await c.scrollToBottom(0)
    })
    await page.waitForTimeout(400)
  }
  await page.waitForTimeout(2500)
  const r = await page.evaluate((t0) => window.__reads(t0), t0)
  return { extra: r.n - before.n, names: r.names.slice(before.n) }
}

const results = []
const med = a => { const s = a.filter(v => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null }
function record(r) {
  results.push(r)
  const f = v => (v == null ? '   -  ' : String(Math.round(v)).padStart(6))
  console.log(`${label.padEnd(8)} ${r.profile.padEnd(7)} ${r.scenario.padEnd(9)} #${r.run} name${f(r.name)} photo${f(r.photo)} photoFull${f(r.photoFull)} main${f(r.main)} done${f(r.done)} reads ${r.reads} (+${r.reqAfterScroll} on scroll) writes ${r.writes}${r.timedOut ? ' TIMEOUT' : ''}`)
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hfdetail-'))
let dirSeq = 0
let knownPlaceId = null

async function openTab(page, tab) {
  await page.evaluate((tab) => document.querySelector('#tab-button-' + tab).click(), tab)
}

async function runTap(profName, run, scenario) {
  const prof = PROFILES[profName]
  const ctx = await newContext(path.join(tmpRoot, `p${dirSeq++}`))
  const page = ctx.pages()[0] || await ctx.newPage()
  attachLogs(page)
  const cdp = await ctx.newCDPSession(page)
  await page.goto(ORIGIN + '/home', { waitUntil: 'load' })
  await page.waitForSelector('#tab-button-explore', { timeout: 30000 })
  await page.waitForTimeout(3000)
  const kind = scenario === 'place' ? 'place' : 'product'
  await openTab(page, kind === 'place' ? 'explore' : 'search')
  const cardSel = kind === 'place'
    ? '.modern-location-card[data-id] .detail-btn'
    : '.modern-product-card:not(.featured-inner-card), .grid-product-card'
  await page.waitForFunction((sel) => [...document.querySelectorAll(sel)].some(el => {
    if (!el.checkVisibility()) return false
    const card = el.closest('.modern-location-card, .modern-product-card, .grid-product-card')
    const img = card && card.querySelector('img')
    return img && img.complete && img.naturalWidth > 0
  }), cardSel, { timeout: 30000 })
  await page.waitForTimeout(2500) // the user looks at the list for a moment
  await warmAssets(page)
  await throttle(cdp, prof)
  const t0 = await page.evaluate(({ sel, kind }) => {
    const el = [...document.querySelectorAll(sel)].find(e => {
      const card = e.closest('.modern-location-card, .modern-product-card, .grid-product-card')
      const img = card && card.querySelector('img')
      return e.checkVisibility() && img && img.complete && img.naturalWidth > 0
    })
    const t0 = performance.now()
    window.__watchDetail(t0, kind)
    window.__blocked.length = 0
    el.click()
    return t0
  }, { sel: cardSel, kind })
  const { ok, reads } = await waitDone(page, t0)
  const dom = await page.evaluate(() => window.__detail)
  if (kind === 'place' && !knownPlaceId) knownPlaceId = (await page.evaluate(() => location.pathname)).split('/')[2]
  const writes = await page.evaluate(() => window.__blocked.length)
  const scrolled = await scrollToBottomAndCount(page, cdp, t0, reads)
  record({ label, profile: profName, scenario, run, ...dom, done: reads.lastEnd, reads: reads.n, readNames: reads.names, reqAfterScroll: scrolled.extra, scrollReadNames: scrolled.names, writes, timedOut: !ok, url: await page.evaluate(() => location.pathname) })
  await ctx.close()
}

async function runCold(profName, run) {
  if (!knownPlaceId) return
  const prof = PROFILES[profName]
  const ctx = await newContext(path.join(tmpRoot, `p${dirSeq++}`))
  const page = ctx.pages()[0] || await ctx.newPage()
  attachLogs(page)
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
  // App assets are local in the native app: only throttle once the bundle is in.
  await page.goto(ORIGIN + '/home', { waitUntil: 'load' }) // fills the HTTP cache with the app code
  await warmAssets(page)
  await page.goto(ORIGIN + '/place/' + knownPlaceId, { waitUntil: 'commit' })
  await page.evaluate(() => window.__watchDetail(0, 'place')).catch(() => {})
  await page.waitForLoadState('domcontentloaded')
  await throttle(cdp, prof)
  await page.evaluate(() => { if (!window.__detail) window.__watchDetail(0, 'place') })
  const { ok, reads } = await waitDone(page, 0)
  const dom = await page.evaluate(() => window.__detail)
  const writes = await page.evaluate(() => window.__blocked.length)
  record({ label, profile: profName, scenario: 'coldPlace', run, ...dom, done: reads.lastEnd, reads: reads.n, readNames: reads.names, reqAfterScroll: 0, writes, timedOut: !ok })
  await ctx.close()
}

for (const profName of profiles) {
  for (let run = 1; run <= RUNS; run++) {
    for (const s of scenarios) {
      try {
        if (s === 'coldPlace') await runCold(profName, run)
        else await runTap(profName, run, s)
      } catch (e) {
        console.log('ERROR', profName, s, run, e.message.slice(0, 300))
      }
    }
  }
}

const outFile = path.resolve(`bench-details-${label}.json`)
fs.writeFileSync(outFile, JSON.stringify(results, null, 2))
console.log('\nMEDIANS', label, `(ms after the tap; ${RUNS} runs)`)
for (const p of profiles) for (const s of scenarios) {
  const rs = results.filter(r => r.profile === p && r.scenario === s)
  if (!rs.length) continue
  const m = k => { const v = med(rs.map(r => r[k])); return v == null ? '-' : Math.round(v) }
  console.log(`${p.padEnd(7)} ${s.padEnd(9)} name ${m('name')}  photo ${m('photo')}  photoFull ${m('photoFull')}  main ${m('main')}  done ${m('done')}  reads ${m('reads')} (+${m('reqAfterScroll')} on scroll)  writes ${m('writes')}`)
}
server.close()
try { fs.rmSync(tmpRoot, { recursive: true, force: true }) } catch { /* Chrome may still hold a file on Windows */ }
process.exit(0)
