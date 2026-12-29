// @vitest-environment node
import { generateKeyPairSync, verify } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { describe, it, expect } from 'vitest'
import { fetchAppStore, fetchPlay } from '../../../supabase/functions/fetch-store-stats/sources'

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const pem = (key: typeof rsa.privateKey) => key.export({ type: 'pkcs8', format: 'pem' }).toString()
const claims = (jwt: string) => JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString())

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const utf16 = (text: string) => new Response(new Uint8Array(Buffer.from('\ufeff' + text, 'utf16le')))

describe('fetchPlay', () => {
  const serviceAccount = JSON.stringify({ client_email: 'stats@example.iam.gserviceaccount.com', private_key: pem(rsa.privateKey) })

  it('signs in as the service account and reads the months asked for', async () => {
    let assertion = ''
    const names: string[] = []
    const fake = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.includes('oauth2.googleapis.com')) {
        assertion = new URLSearchParams(String(init?.body)).get('assertion')!
        return json({ access_token: 'token' })
      }
      const name = decodeURIComponent(url.split('/o/')[1].split('?')[0])
      names.push(name)
      if (name.includes('installs_')) return utf16('Date,Package Name,Country,Daily Device Installs,Daily Device Uninstalls,Installs on active devices\n2026-12-01,app,TW,5,1,9\n')
      return new Response('', { status: 404 })
    }) as typeof fetch

    const result = await fetchPlay({ serviceAccount, bucket: 'gs://pubsite_prod_rev_1/', packageName: 'com.example.app' }, 2, new Date('2027-01-05T00:00:00Z'), fake)

    const [header, payload, signature] = assertion.split('.')
    expect(verify('RSA-SHA256', Buffer.from(`${header}.${payload}`), rsa.publicKey, Buffer.from(signature, 'base64url'))).toBe(true)
    expect(claims(assertion).scope).toBe('https://www.googleapis.com/auth/devstorage.read_only')
    expect(names).toContain('stats/installs/installs_com.example.app_202612_country.csv')
    expect(names).toContain('stats/crashes/crashes_com.example.app_202701_overview.csv')
    expect(result.batches.flat().some((r) => r.country === 'TW' && r.installs === 5)).toBe(true)
    // A month Google has not written yet is normal, not an error.
    expect(result.problems).toEqual([])
  })

  it('reports a refused download instead of staying silent', async () => {
    const fake = (async (input: string | URL) => String(input).includes('oauth2') ? json({ access_token: 't' }) : new Response('denied', { status: 403 })) as typeof fetch
    const result = await fetchPlay({ serviceAccount, bucket: 'pubsite_prod_rev_1', packageName: 'a' }, 1, new Date('2026-12-05T00:00:00Z'), fake)
    expect(result.problems[0]).toContain('403')
  })
})

describe('fetchAppStore', () => {
  const config = { keyId: 'KEY', issuerId: 'ISSUER', privateKey: pem(ec.privateKey), appId: '1' }

  it('creates the ongoing request the first time and says reports are not ready yet', async () => {
    const posts: unknown[] = []
    const fake = (async (input: string | URL, init?: RequestInit) => {
      if (init?.method === 'POST') { posts.push(JSON.parse(String(init.body))); return json({ data: { id: 'R' } }, 201) }
      return json({ data: [] })
    }) as typeof fetch
    const result = await fetchAppStore(config, new Date('2026-12-05T00:00:00Z'), fake)
    expect(posts).toHaveLength(1)
    expect(result.problems.join()).toContain('1 to 2 days')
  })

  it('downloads the daily segments of the three reports with a signed token', async () => {
    let token = ''
    const fake = (async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.startsWith('https://files.example/')) {
        return new Response(new Uint8Array(gzipSync('Date\tApp Apple Identifier\tDownload Type\tTerritory\tCounts\n2026-12-01\t1\tFirst-time download\tTW\t4\n')))
      }
      token = String((init?.headers as Record<string, string>).Authorization).slice(7)
      if (url.includes('/apps/1/analyticsReportRequests')) return json({ data: [{ id: 'R', attributes: { accessType: 'ONGOING', stoppedDueToInactivity: false } }] })
      if (url.includes('category%5D=COMMERCE')) return json({ data: [{ id: 'D', attributes: { name: 'App Store Downloads Standard' } }] })
      if (url.includes('category%5D=APP_USAGE')) return json({ data: [] })
      if (url.includes('/analyticsReports/D/instances')) return json({ data: [{ id: 'I', attributes: { processingDate: '2026-12-03', granularity: 'DAILY' } }] })
      if (url.includes('/analyticsReportInstances/I/segments')) return json({ data: [{ attributes: { url: 'https://files.example/a.csv.gz' } }] })
      throw new Error(`unexpected ${url}`)
    }) as typeof fetch

    const result = await fetchAppStore(config, new Date('2026-12-05T00:00:00Z'), fake)

    const [header, payload, signature] = token.split('.')
    expect(verify('SHA256', Buffer.from(`${header}.${payload}`), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true)
    expect(claims(token).aud).toBe('appstoreconnect-v1')
    expect(result.batches.flat().find((r) => r.country === 'ALL')?.downloads).toBe(4)
    // The two usage reports were not listed, so that is said out loud.
    expect(result.problems).toHaveLength(2)
  })
})
