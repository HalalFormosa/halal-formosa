// @vitest-environment node
import { gzipSync } from 'node:zlib'
import { describe, it, expect } from 'vitest'
import {
  appleCrashes, appleDownloads, appleInstalls, decodeReport, latestPerDate, parseTable, playCrashes, playInstalls, playRatings,
} from '../../../supabase/functions/fetch-store-stats/parse'

const utf16 = (text: string) => new Uint8Array(Buffer.from('\ufeff' + text, 'utf16le'))

describe('report files', () => {
  it('reads UTF-16 (Play), gzip (Apple) and plain UTF-8', async () => {
    expect(await decodeReport(utf16('Date,Country\n'))).toBe('Date,Country\n')
    expect(await decodeReport(new Uint8Array(gzipSync('Date\tCounts\n')))).toBe('Date\tCounts\n')
    expect(await decodeReport(new TextEncoder().encode('Date\n'))).toBe('Date\n')
  })

  it('finds columns by name, with commas or tabs and quoted values', () => {
    expect(parseTable('Date,App Name,Counts\r\n2026-12-01,"Halal, Formosa",3\r\n')).toEqual([{ date: '2026-12-01', 'app name': 'Halal, Formosa', counts: '3' }])
    expect(parseTable('Date\tCounts\n2026-12-01\t3\n')).toEqual([{ date: '2026-12-01', counts: '3' }])
  })
})

describe('Google Play', () => {
  const installs = parseTable('Date,Package Name,Country,Daily Device Installs,Daily Device Uninstalls,Daily User Installs,Daily User Uninstalls,Installs on active devices\n'
    + '2026-12-01,app,TW,5,1,4,1,100\n2026-12-01,app,ID,3,0,3,0,40\n2026-12-01,app,,1,0,1,0,2\n')

  it('keeps each country and adds an ALL total', () => {
    const rows = playInstalls(installs)
    expect(rows.find((r) => r.country === 'TW')).toEqual({ store: 'play', date: '2026-12-01', country: 'TW', installs: 5, uninstalls: 1, active_devices: 100 })
    expect(rows.find((r) => r.country === 'ALL')).toEqual({ store: 'play', date: '2026-12-01', country: 'ALL', installs: 9, uninstalls: 1, active_devices: 142 })
    expect(rows.map((r) => r.country).sort()).toEqual(['ALL', 'ID', 'TW', 'UNKNOWN'])
  })

  it('reads ratings per country and leaves empty or NA values empty', () => {
    const rows = playRatings(parseTable('Date,Package Name,Country,Daily Average Rating,Total Average Rating\n2026-12-01,app,TW,NA,4.50\n'))
    expect(rows).toEqual([{ store: 'play', date: '2026-12-01', country: 'TW', rating_daily: null, rating_total: 4.5 }])
  })

  it('totals crashes and ANRs as ALL, since Play has no crash report by country', () => {
    const rows = playCrashes(parseTable('Date,Package Name,App Version Code,Daily Crashes,Daily ANRs\n2026-12-01,app,31,2,1\n2026-12-01,app,30,1,0\n'))
    expect(rows).toEqual([{ store: 'play', date: '2026-12-01', country: 'ALL', crashes: 3, anrs: 1 }])
  })
})

describe('App Store', () => {
  const head = 'Date\tApp Apple Identifier\tDownload Type\tTerritory\tCounts\n'

  it('separates first-time downloads, redownloads and updates', () => {
    const rows = appleDownloads(parseTable(head + '2026-12-01\t1\tFirst-time download\tTW\t4\n2026-12-01\t1\tRedownload\tTW\t2\n2026-12-01\t1\tAuto-update\tTW\t9\n2026-12-01\t1\tRestore\tTW\t7\n'), '1')
    expect(rows.find((r) => r.country === 'TW')).toEqual({ store: 'app_store', date: '2026-12-01', country: 'TW', downloads: 4, redownloads: 2, updates: 9 })
    expect(rows.find((r) => r.country === 'ALL')?.downloads).toBe(4)
  })

  it('counts installs and deletions of this app only', () => {
    const rows = appleInstalls(parseTable('Date\tApp Apple Identifier\tEvent\tTerritory\tCounts\n2026-12-01\t1\tInstall\tTW\t6\n2026-12-01\t1\tDelete\tTW\t2\n2026-12-01\t999\tInstall\tTW\t50\n'), '1')
    expect(rows.find((r) => r.country === 'ALL')).toEqual({ store: 'app_store', date: '2026-12-01', country: 'ALL', installs: 6, uninstalls: 2 })
  })

  it('totals crashes as ALL', () => {
    const rows = appleCrashes(parseTable('Date\tApp Apple Identifier\tCrashes\n2026-12-01\t1\t2\n2026-12-01\t1\t3\n'), '1')
    expect(rows).toEqual([{ store: 'app_store', date: '2026-12-01', country: 'ALL', crashes: 5 }])
  })

  it('lets the newer report replace a date instead of adding to it', () => {
    const older = appleCrashes(parseTable('Date\tCrashes\n2026-12-01\t2\n2026-12-02\t1\n'), '1')
    const newer = appleCrashes(parseTable('Date\tCrashes\n2026-12-01\t3\n'), '1')
    expect(latestPerDate([older, newer]).map((r) => [r.date, r.crashes])).toEqual([['2026-12-02', 1], ['2026-12-01', 3]])
  })
})
