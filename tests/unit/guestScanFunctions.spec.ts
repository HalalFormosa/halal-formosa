// @vitest-environment node
/**
 * Runs the real google-ocr and google-translate handlers with the database, Google and Discord faked,
 * to check the two guest guards: a limit on translated text, and an alert when guest scans are paused.
 */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'

const state = vi.hoisted(() => ({ anonymous: true, verdict: {} as Record<string, unknown> }))
const fakeClient = vi.hoisted(() => () => ({
  auth: { getUser: async () => ({ data: { user: { id: 'u1', is_anonymous: state.anonymous } }, error: null }) },
  rpc: async (name: string) => ({ data: name === 'consume_guest_translate' ? true : state.verdict, error: null }),
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { value: 'true' } }) }) }) }),
}))
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: fakeClient }))
vi.mock('jsr:@supabase/functions-js/edge-runtime.d.ts', () => ({}))

const WEBHOOK = 'https://discord.test/alerts'
const LONG_TEXT = '成分'.repeat(2000) // 4,000 characters
const jwt = ['e30', Buffer.from(JSON.stringify({ is_anonymous: true })).toString('base64url'), 'sig'].join('.')

type Handler = (req: Request) => Promise<Response>
let ocr: Handler
let translate: Handler
let translatedChars: number[] = []
let discord: string[] = []

beforeAll(async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const env: Record<string, string> = {
    SUPABASE_URL: 'https://db.test',
    SUPABASE_SERVICE_ROLE_KEY: 'server-key',
    GUEST_IP_SALT: 'salt',
    GCP_CLIENT_EMAIL: 'scan@test.invalid',
    GCP_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    GOOGLE_TRANSLATION_API_KEY: 'k',
    DISCORD_WEBHOOK_URL_ALERTS: WEBHOOK,
  }
  let served: Handler | undefined
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: Handler) => { served = h } })
  vi.stubGlobal('fetch', async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })
    if (url === WEBHOOK) { discord.push(String(JSON.parse(String(init?.body)).content)); return reply({}) }
    if (url.includes('oauth2')) return reply({ access_token: 't' })
    if (url.includes('vision')) return reply({ responses: [{ fullTextAnnotation: { text: LONG_TEXT } }] })
    if (url.includes('translation')) {
      translatedChars.push(JSON.parse(String(init?.body)).q.length)
      return reply({ data: { translations: [{ translatedText: 'ingredients' }] } })
    }
    throw new Error(`unexpected fetch ${url}`)
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await import('../../supabase/functions/google-ocr/index.ts')
  ocr = served!
  await import('../../supabase/functions/google-translate/index.ts')
  translate = served!
})

beforeEach(() => {
  state.anonymous = true
  state.verdict = { allowed: true, reason: 'ok' }
  translatedChars = []
  discord = []
})

const post = (body: unknown) =>
  new Request('https://db.test/fn', { method: 'POST', headers: { authorization: `Bearer ${jwt}` }, body: JSON.stringify(body) })

describe('guest text limit', () => {
  it('google-ocr translates only the first 1,500 characters of a guest scan', async () => {
    const res = await ocr(post({ imageBase64: 'aGk=', translate: true }))
    expect(res.status).toBe(200)
    expect(translatedChars).toEqual([1500])
    expect((await res.json()).text).toHaveLength(4000) // the label text itself is never cut
  })

  it('google-ocr still translates a member scan in full', async () => {
    state.anonymous = false
    await ocr(post({ imageBase64: 'aGk=', translate: true }))
    expect(translatedChars).toEqual([4000])
  })

  it('google-translate cuts guest text to 1,500 characters', async () => {
    await translate(post({ text: LONG_TEXT, target: 'en' }))
    expect(translatedChars).toEqual([1500])
  })

  it('google-translate keeps the old limit for a member', async () => {
    state.anonymous = false
    await translate(post({ text: LONG_TEXT, target: 'en' }))
    expect(translatedChars).toEqual([4000])
  })
})

describe('pause alert', () => {
  it('tells Discord when this scan paused guest scanning, and still scans', async () => {
    state.verdict = { allowed: true, reason: 'ok', paused_now: true, hourly: 15 }
    const res = await ocr(post({ imageBase64: 'aGk=', translate: true }))
    expect(res.status).toBe(200)
    expect(discord).toHaveLength(1)
    expect(discord[0]).toContain('paused')
    expect(discord[0]).toContain('15')
  })

  it('stays quiet on an ordinary guest scan', async () => {
    await ocr(post({ imageBase64: 'aGk=', translate: true }))
    expect(discord).toEqual([])
  })
})
