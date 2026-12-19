// Explore open-time benchmark (see src/utils/perfMarks.ts for the marks it reads).
//
//   npx vite build --mode production --outDir <dir>
//   npm i --no-save playwright-core           # uses your installed Chrome
//   node scripts/bench-explore.mjs <dir> <label> [runs=3] [profiles=none,slow4g,3g]
//        [scenarios=first,firstSlowGps,firstSlowLaunch,returning,reopen,coldExplore]
//
// Emulates a mid-range Android phone (390x844, CPU 4x slower) in Taipei.
// Supabase writes (analytics, logs) are answered locally and never reach the
// live database; reads do hit the live project (a few hundred KB per run).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright-core'

const [, , distDirArg, label = 'run', runsArg = '3', profArg = 'none,slow4g,3g', scenArg = 'first,returning,reopen,coldExplore'] = process.argv
const distDir = path.resolve(distDirArg)
const RUNS = Number(runsArg)
const PROFILES = {
  none: null,
  slow4g: { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8 },   // Lighthouse "Slow 4G"
  '3g': { latency: 400, down: 700e3 / 8, up: 400e3 / 8 },     // regular 3G
}
const profiles = profArg.split(',')
const scenarios = scenArg.split(',')
const CPU_RATE = 4
const TAIPEI = { latitude: 25.0418, longitude: 121.5437 } // Da'an, Taipei
const TIMEOUT = 30000

// ---------- static server with SPA fallback ----------
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.txt': 'text/plain' }
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  let f = path.join(distDir, p)
  if (!f.startsWith(path.resolve(distDir)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(distDir, 'index.html')
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
  fs.createReadStream(f).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const ORIGIN = `http://localhost:${server.address().port}`

// ---------- in-page helpers ----------
const INIT = ({ gpsDelay }) => {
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
  // Simulate a slow first GPS fix (permission granted, no fix yet).
  if (gpsDelay > 0 && navigator.geolocation) {
    const g = navigator.geolocation
    const ow = g.watchPosition.bind(g), og = g.getCurrentPosition.bind(g)
    const start = Date.now()
    const wrap = cb => pos => { const wait = gpsDelay - (Date.now() - start); if (wait > 0) setTimeout(() => cb(pos), wait); else cb(pos) }
    g.watchPosition = (s, e, o) => ow(wrap(s), e, o)
    g.getCurrentPosition = (s, e, o) => og(wrap(s), e, o)
  }
  // Watch for the Explore DOM milestones every frame, from a given t0.
  window.__watchExplore = (t0) => {
    const out = { t0 }
    window.__explore = out
    const visible = el => el && el.checkVisibility ? el.checkVisibility() : !!(el && el.offsetParent)
    const tick = () => {
      const now = performance.now()
      const page = [...document.querySelectorAll('.ion-page')].find(p => p.querySelector(':scope > .explore-header') && !p.classList.contains('ion-page-hidden') && !p.classList.contains('ion-page-invisible'))
      if (page && out.shell == null && visible(page.querySelector('.explore-header'))) out.shell = now - t0
      if (page && out.cards == null) {
        const c = page.querySelector('.modern-location-card[data-id]')
        if (c && visible(c)) out.cards = now - t0
      }
      if (out.mapTiles == null) {
        const m = performance.getEntriesByName('explore:tiles')[0]
        if (m && m.startTime >= t0) out.mapTiles = m.startTime - t0
      }
      if (out.shell == null || out.cards == null) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
}

async function readMarks(page, t0) {
  return page.evaluate((t0) => {
    const r = {}
    for (const n of ['explore:setup', 'explore:mounted', 'explore:data', 'explore:data-cache', 'explore:data-network', 'explore:map-ready', 'explore:pins', 'explore:tiles']) {
      const m = performance.getEntriesByName(n)[0]
      if (m) r[n.replace('explore:', '')] = Math.round(m.startTime - t0)
    }
    return r
  }, t0)
}

async function newContext(userDataDir, gpsDelay) {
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
  await ctx.addInitScript(INIT, { gpsDelay })
  return ctx
}

async function throttle(cdp, prof) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
  if (!prof) {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 })
  } else {
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: prof.latency, downloadThroughput: prof.down, uploadThroughput: prof.up })
  }
}

async function waitDone(page, needMap = true) {
  const start = Date.now()
  while (Date.now() - start < TIMEOUT) {
    const done = await page.evaluate((needMap) => {
      const e = window.__explore || {}
      const tiles = performance.getEntriesByName('explore:tiles').length > 0
      return e.cards != null && (!needMap || tiles)
    }, needMap).catch(() => false)
    if (done) return true
    await page.waitForTimeout(100)
  }
  return false
}

async function tapExplore(page) {
  return page.evaluate(() => {
    const btn = document.querySelector('#tab-button-explore')
    const t0 = performance.now()
    window.__watchExplore(t0)
    btn.click()
    return t0
  })
}
async function tapHome(page) {
  await page.evaluate(() => document.querySelector('#tab-button-home').click())
}

async function loadHome(page) {
  page.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 300)))
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)) })
  await page.goto(ORIGIN + '/home', { waitUntil: 'load' })
  try { await page.waitForSelector('#tab-button-explore', { timeout: 30000 }) } catch (e) {
    await page.screenshot({ path: 'fail.png' })
    console.log('FAIL url', page.url(), await page.evaluate(() => document.body.innerText.slice(0, 400)))
    throw e
  }
  await page.waitForTimeout(4000) // let Home settle (its own fetches) like a user glancing at it
}

const results = []
function record(r) {
  results.push(r)
  const f = v => (v == null ? '   -  ' : String(Math.round(v)).padStart(6))
  console.log(`${label.padEnd(10)} ${r.profile.padEnd(7)} ${r.scenario.padEnd(12)} #${r.run} shell${f(r.shell)} cards${f(r.cards)} data${f(r.data)}(${r.dataSrc}) mapReady${f(r['map-ready'])} pins${f(r.pins)} tiles${f(r.tiles)}${r.timedOut ? ' TIMEOUT' : ''}`)
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'hfbench-'))
let dirSeq = 0

for (const profName of profiles) {
  const prof = PROFILES[profName]
  for (let run = 1; run <= RUNS; run++) {
    const dir = path.join(tmpRoot, `p${dirSeq++}`)
    // ---- first: brand-new install, tap Explore for the first time ----
    const firstVariants = [...(scenarios.includes('first') ? [['first', 0]] : []), ...(scenarios.includes('firstSlowGps') ? [['firstSlowGps', 4000]] : [])]
    for (const [scenName, gpsDelay] of firstVariants) {
      const ctx = await newContext(scenName === 'first' ? dir : dir + '-gps', gpsDelay)
      const page = ctx.pages()[0] || await ctx.newPage()
      const cdp = await ctx.newCDPSession(page)
      await loadHome(page)
      await throttle(cdp, prof)
      const t0 = await tapExplore(page)
      const ok = await waitDone(page)
      const dom = await page.evaluate(() => window.__explore)
      const marks = await readMarks(page, t0)
      record({ label, profile: profName, scenario: scenName, run, ...dom, ...marks, dataSrc: marks['data-cache'] != null ? 'cache' : 'net', timedOut: !ok })
      await page.waitForTimeout(3000) // let caches persist
      await ctx.close()
    }
    // ---- firstSlowLaunch: fresh install on a slow network from launch (the warm-up
    // has to download over it too), a few seconds on Home, then Explore ----
    if (scenarios.includes('firstSlowLaunch')) {
      const ctx = await newContext(dir + '-slow', 0)
      const page = ctx.pages()[0] || await ctx.newPage()
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
      await page.goto(ORIGIN + '/home', { waitUntil: 'domcontentloaded' })
      await throttle(cdp, prof)
      await page.waitForSelector('#tab-button-explore', { timeout: 60000 })
      await page.waitForTimeout(5000)
      const t0 = await tapExplore(page)
      const ok = await waitDone(page)
      const dom = await page.evaluate(() => window.__explore)
      const marks = await readMarks(page, t0)
      record({ label, profile: profName, scenario: 'firstSlowLaunch', run, ...dom, ...marks, dataSrc: marks['data-cache'] != null ? 'cache' : 'net', timedOut: !ok })
      await ctx.close()
    }
    // ---- returning: same profile (localStorage + HTTP cache), new app launch ----
    if (scenarios.includes('returning') || scenarios.includes('reopen')) {
      const ctx = await newContext(dir, 0)
      const page = ctx.pages()[0] || await ctx.newPage()
      const cdp = await ctx.newCDPSession(page)
      await loadHome(page)
      await throttle(cdp, prof)
      let t0 = await tapExplore(page)
      let ok = await waitDone(page)
      let dom = await page.evaluate(() => window.__explore)
      let marks = await readMarks(page, t0)
      if (scenarios.includes('returning')) record({ label, profile: profName, scenario: 'returning', run, ...dom, ...marks, dataSrc: marks['data-cache'] != null ? 'cache' : 'net', timedOut: !ok })
      if (scenarios.includes('reopen')) {
        await page.waitForTimeout(3000)
        await tapHome(page)
        await page.waitForTimeout(2500)
        await tapExplore(page)
        ok = await waitDone(page, false)
        dom = await page.evaluate(() => window.__explore)
        record({ label, profile: profName, scenario: 'reopen', run, ...dom, dataSrc: '-', timedOut: !ok })
      }
      await ctx.close()
    }
    // ---- coldExplore: app launched straight onto /explore (returning user) ----
    if (scenarios.includes('coldExplore')) {
      const ctx = await newContext(dir, 0)
      const page = ctx.pages()[0] || await ctx.newPage()
      const cdp = await ctx.newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_RATE })
      // App assets are local in the native app: only throttle once the bundle is in.
      await page.goto(ORIGIN + '/explore', { waitUntil: 'commit' })
      await page.evaluate(() => window.__watchExplore(0)).catch(() => {})
      await page.waitForLoadState('domcontentloaded')
      await throttle(cdp, prof)
      await page.evaluate(() => { if (!window.__explore) window.__watchExplore(0) })
      const ok = await waitDone(page)
      const dom = await page.evaluate(() => window.__explore)
      const marks = await readMarks(page, 0)
      record({ label, profile: profName, scenario: 'coldExplore', run, ...dom, ...marks, dataSrc: marks['data-cache'] != null ? 'cache' : 'net', timedOut: !ok })
      await ctx.close()
    }
  }
}

const outFile = path.resolve(`bench-explore-${label}.json`)
fs.writeFileSync(outFile, JSON.stringify(results, null, 2))

// medians
const med = a => { const s = a.filter(v => v != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null }
console.log('\nMEDIANS', label)
for (const p of profiles) for (const s of ['first', 'firstSlowGps', 'firstSlowLaunch', 'returning', 'reopen', 'coldExplore']) {
  const rs = results.filter(r => r.profile === p && r.scenario === s)
  if (!rs.length) continue
  const m = k => { const v = med(rs.map(r => r[k])); return v == null ? '-' : Math.round(v) }
  console.log(`${p.padEnd(7)} ${s.padEnd(12)} shell ${m('shell')}  cards ${m('cards')}  data ${m('data')}  mapReady ${m('map-ready')}  pins ${m('pins')}  tiles ${m('tiles')}`)
}
server.close()
fs.rmSync(tmpRoot, { recursive: true, force: true })
process.exit(0)
