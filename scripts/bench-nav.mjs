// Tap-to-page benchmark: how long from tapping a place card (Explore) or a
// product (Search) until the detail page is on screen, first and second tap.
// Also measures what the idle route prefetch (src/services/routePrefetch.ts)
// costs the main thread while the user sits on Home.
//
//   npx vite build --mode production --outDir <dir>
//   npm i --no-save playwright-core           # uses your installed Chrome
//   node scripts/bench-nav.mjs <dir> <label> [runs=3] [profiles=none] [scenarios=place,item,idle]
//
// Phone viewport (390x844), CPU 4x slower, from launch. App files come from a
// local server (in the native app they are local files too); Supabase reads hit
// the live project (small: one Explore page, one product list, one detail each).
// Supabase writes (analytics, logs) are answered locally and never sent.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright-core'

const [, , distDirArg, label = 'run', runsArg = '3', profArg = 'none', scenArg = 'place,item,idle'] = process.argv
const distDir = path.resolve(distDirArg)
const RUNS = Number(runsArg)
const PROFILES = {
  none: null,
  slow4g: { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8 },
}
const profiles = profArg.split(',')
const scenarios = scenArg.split(',')
const CPU_RATE = 4
const TAIPEI = { latitude: 25.0418, longitude: 121.5437 }
const HOME_WAIT = 15000   // time on Home before navigating (prefetch starts ~4 s after launch)

// ---------- static server with SPA fallback ----------
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain' }
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let f = path.join(distDir, p)
  if (!f.startsWith(path.resolve(distDir)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { if (process.env.DEBUG_404 && path.extname(p)) console.log('404', p); f = path.join(distDir, 'index.html') }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
  fs.createReadStream(f).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const ORIGIN = `http://localhost:${server.address().port}`

// ---------- in-page helpers ----------
const INIT = () => {
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false })
  // Block analytics / write traffic so benchmark runs never touch live data.
  const origFetch = window.fetch.bind(window)
  window.__blocked = []
  window.fetch = (input, init = {}) => {
    const url = typeof input === 'string' ? input : input.url
    const method = (init.method || (typeof input !== 'string' && input.method) || 'GET').toUpperCase()
    if (url.includes('supabase.co') && method !== 'GET' && method !== 'HEAD') {
      const isRpc = url.includes('/rest/v1/rpc/')
      const isAuth = url.includes('/auth/v1/')
      const writeRpc = /log|impression|increment|track|record|insert|update|claim|award/i.test(url)
      if ((!isRpc && !isAuth) || writeRpc) {
        window.__blocked.push(method + ' ' + url.split('?')[0])
        return Promise.resolve(new Response('[]', { status: 201, headers: { 'Content-Type': 'application/json' } }))
      }
    }
    if (/vercel|onesignal|googletagmanager|google-analytics/.test(url)) return Promise.resolve(new Response('{}', { status: 200 }))
    return origFetch(input, init)
  }
  // Long tasks, for the idle-cost window.
  window.__longtasks = []
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__longtasks.push([e.startTime, e.duration]) })
      .observe({ type: 'longtask', buffered: true })
  } catch { /* not supported */ }

  // Tap an element and watch, every frame, for the new page to appear and settle.
  window.__tapAndWatch = (el, pathPrefix) => {
    const before = new Set(document.querySelectorAll('ion-router-outlet > .ion-page'))
    const out = { done: false, frames: [] }
    window.__nav = out
    const t0 = performance.now()
    out.t0 = t0
    let last = t0
    const visible = e => e && (e.checkVisibility ? e.checkVisibility() : !!e.offsetParent)
    const tick = () => {
      const now = performance.now()
      out.frames.push(now - last); last = now
      if (location.pathname.startsWith(pathPrefix)) {
        if (out.route == null) out.route = now - t0
        const page = [...document.querySelectorAll('ion-router-outlet > .ion-page')].find(p => !before.has(p) && p.isConnected)
        if (page && out.mounted == null) out.mounted = now - t0
        if (page && out.appear == null && !page.classList.contains('ion-page-invisible') && visible(page.querySelector('ion-header, ion-content'))) out.appear = now - t0
        if (page && out.appear != null && out.settled == null) {
          const cs = getComputedStyle(page)
          const still = (cs.transform === 'none' || cs.transform === 'matrix(1, 0, 0, 1, 0, 0)') && Number(cs.opacity) > 0.99
          const oldHidden = [...before].every(p => !p.isConnected || p.classList.contains('ion-page-hidden') || !visible(p))
          if (still && oldHidden) out.settled = now - t0
        }
      }
      if (out.settled != null && now - t0 > out.settled + 300) { out.done = true; return }
      if (now - t0 > 20000) { out.done = true; return }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    el.click()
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
  if (prof) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: prof.latency, downloadThroughput: prof.down, uploadThroughput: prof.up })
}

async function launch(dir, prof) {
  const ctx = await newContext(dir)
  const page = ctx.pages()[0] || await ctx.newPage()
  page.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 300)))
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Performance.enable')
  await throttle(cdp, prof)
  await page.goto(ORIGIN + '/home', { waitUntil: 'load' })
  await page.waitForSelector('#tab-button-explore', { timeout: 60000 })
  return { ctx, page, cdp }
}

async function metrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics')
  const m = Object.fromEntries(metrics.map(x => [x.name, x.value]))
  return { task: m.TaskDuration * 1000, script: m.ScriptDuration * 1000, layout: m.LayoutDuration * 1000, style: m.RecalcStyleDuration * 1000, js: m.JSHeapUsedSize }
}

// Tap the first visible element matching `sel` and wait for `pathPrefix`'s page to settle.
async function tap(page, sel, pathPrefix) {
  await page.waitForFunction((sel) => [...document.querySelectorAll(sel)].some(e => !e.querySelector('ion-skeleton-text') && (e.checkVisibility ? e.checkVisibility() : e.offsetParent)), sel, { timeout: 30000 })
  await page.evaluate(({ sel, pathPrefix }) => {
    const el = [...document.querySelectorAll(sel)].find(e => !e.querySelector('ion-skeleton-text') && (e.checkVisibility ? e.checkVisibility() : e.offsetParent))
    window.__tapAndWatch(el, pathPrefix)
  }, { sel, pathPrefix })
  await page.waitForFunction(() => window.__nav && window.__nav.done, null, { timeout: 30000 })
  return page.evaluate(() => {
    const n = window.__nav
    const fr = n.frames.slice(1)
    const until = n.settled ?? Infinity
    let acc = 0
    const inTransition = fr.filter(d => { acc += d; return acc <= until })
    return {
      route: n.route, mounted: n.mounted, appear: n.appear, settled: n.settled,
      maxFrame: Math.max(0, ...inTransition), longFrames: inTransition.filter(d => d > 50).length,
    }
  })
}

async function back(page) {
  await page.evaluate(() => history.back())
  await page.waitForTimeout(2500)
}

const SCEN = {
  place: { tab: '#tab-button-explore', card: '.modern-location-card[data-id] .detail-btn', prefix: '/place/' },
  item: { tab: '#tab-button-search', card: '.modern-product-card:not(.honeypot-card), .grid-product-card:not(.honeypot-card)', prefix: '/item/' },
}

const results = []
const f = v => (v == null ? '    - ' : String(Math.round(v)).padStart(6))
function record(r) {
  results.push(r)
  if (r.scenario === 'idle') {
    console.log(`${label.padEnd(8)} ${r.profile.padEnd(6)} idle   #${r.run} task${f(r.task)} script${f(r.script)} style${f(r.style)} layout${f(r.layout)} longest${f(r.longest)} longSum${f(r.longSum)} prefetch ${f(r.pfStart)}..${f(r.pfDone)} heap+${f(r.heapKB)}KB`)
  } else {
    console.log(`${label.padEnd(8)} ${r.profile.padEnd(6)} ${r.scenario.padEnd(6)} #${r.run} tap${r.tap} route${f(r.route)} mounted${f(r.mounted)} appear${f(r.appear)} settled${f(r.settled)} maxFrame${f(r.maxFrame)} long${f(r.longFrames)}`)
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hfnav-'))
let seq = 0
for (const profName of profiles) {
  const prof = PROFILES[profName]
  for (let run = 1; run <= RUNS; run++) {
    // ---- idle: what the app does on Home 3.5 s .. HOME_WAIT after launch ----
    if (scenarios.includes('idle')) {
      const { ctx, page, cdp } = await launch(path.join(tmpRoot, `p${seq++}`), prof)
      const nav0 = await page.evaluate(() => performance.timeOrigin)
      await page.waitForTimeout(3500)
      const a = await metrics(cdp)
      const tA = await page.evaluate(() => performance.now())
      await page.waitForTimeout(HOME_WAIT - 3500)
      const b = await metrics(cdp)
      const extra = await page.evaluate((tA) => {
        const lt = window.__longtasks.filter(([s]) => s >= tA)
        const m = n => performance.getEntriesByName(n)[0]?.startTime
        return { longest: Math.max(0, ...lt.map(x => x[1])), longSum: lt.reduce((s, x) => s + x[1], 0), pfStart: m('prefetch:start'), pfDone: m('prefetch:done') }
      }, tA)
      void nav0
      record({ label, profile: profName, scenario: 'idle', run, task: b.task - a.task, script: b.script - a.script, style: b.style - a.style, layout: b.layout - a.layout, heapKB: (b.js - a.js) / 1024, ...extra })
      await ctx.close()
    }
    for (const s of ['place', 'item']) {
      if (!scenarios.includes(s)) continue
      const sc = SCEN[s]
      const { ctx, page } = await launch(path.join(tmpRoot, `p${seq++}`), prof)
      await page.waitForTimeout(HOME_WAIT - 3000)
      await page.evaluate((sel) => document.querySelector(sel).click(), sc.tab)
      await page.waitForTimeout(3000)
      const r1 = await tap(page, sc.card, sc.prefix)
      record({ label, profile: profName, scenario: s, run, tap: 1, ...r1 })
      await back(page)
      const r2 = await tap(page, sc.card, sc.prefix)
      record({ label, profile: profName, scenario: s, run, tap: 2, ...r2 })
      await ctx.close()
    }
  }
}

fs.writeFileSync(path.resolve(`bench-nav-${label}.json`), JSON.stringify(results, null, 2))
const med = a => { const s = a.filter(v => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null }
console.log('\nMEDIANS', label)
for (const p of profiles) {
  for (const s of ['place', 'item']) for (const t of [1, 2]) {
    const rs = results.filter(r => r.profile === p && r.scenario === s && r.tap === t)
    if (!rs.length) continue
    const m = k => { const v = med(rs.map(r => r[k])); return v == null ? '-' : Math.round(v) }
    console.log(`${p.padEnd(6)} ${s.padEnd(6)} tap${t} route ${m('route')}  mounted ${m('mounted')}  appear ${m('appear')}  settled ${m('settled')}  maxFrame ${m('maxFrame')}  longFrames ${m('longFrames')}`)
  }
  const rs = results.filter(r => r.profile === p && r.scenario === 'idle')
  if (rs.length) {
    const m = k => { const v = med(rs.map(r => r[k])); return v == null ? '-' : Math.round(v) }
    console.log(`${p.padEnd(6)} idle   task ${m('task')}  script ${m('script')}  style ${m('style')}  layout ${m('layout')}  longest ${m('longest')}  longSum ${m('longSum')}  prefetch ${m('pfStart')}..${m('pfDone')}  heap+ ${m('heapKB')}KB`)
  }
}
server.close()
fs.rmSync(tmpRoot, { recursive: true, force: true })
process.exit(0)
