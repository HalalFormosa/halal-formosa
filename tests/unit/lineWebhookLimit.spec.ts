// @vitest-environment node
/** Runs the real line-webhook handler with LINE, the database and the analysis faked. */
import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { createHmac } from 'node:crypto'

const db = vi.hoisted(() => ({ usage: [] as string[], triggers: new Set<string>() }))
vi.mock('jsr:@supabase/functions-js/edge-runtime.d.ts', () => ({}))
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({
  createClient: () => ({
    from: (table: string) => {
      let key = ''
      const query = {
        select: () => query,
        eq: (_column: string, value: string) => { key = value; return query },
        gte: () => query,
        maybeSingle: async () => ({ data: table === 'line_triggers' && db.triggers.has(key) ? { timestamp: 1 } : null }),
        // awaiting the query itself is how the handler reads today's count
        then: (done: (r: unknown) => unknown) => done({ count: db.usage.filter((u) => u === key).length, error: null }),
        insert: async (row: { source_key: string }) => { if (table === 'line_usage_log') db.usage.push(row.source_key); return { error: null } },
        upsert: async (row: { source_key: string }) => { if (table === 'line_triggers') db.triggers.add(row.source_key); return { error: null } },
        delete: () => ({ eq: async (_column: string, value: string) => { db.triggers.delete(value); return { error: null } } }),
      }
      return query
    },
  }),
}))

const PLAY = 'https://play.google.com/store/apps/details?id=com.rcreative.halalformosa'
const APPLE = 'https://apps.apple.com/app/id6771660859'

let handler: (req: Request) => Promise<Response>
let sent: string[] = []
let analyses = 0
let n = 0

beforeAll(async () => {
  const env: Record<string, string> = { LINE_CHANNEL_SECRET: 'secret', LINE_CHANNEL_ACCESS_TOKEN: 't', SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k' }
  vi.stubGlobal('Deno', { env: { get: (k: string) => env[k] }, serve: (h: typeof handler) => { handler = h } })
  vi.stubGlobal('fetch', async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('api-data.line.me')) return new Response(new Uint8Array([1]))
    if (url.includes('analyze-product')) { analyses++; return new Response(JSON.stringify({ productName: 'Crackers', status: 'Muslim-friendly' })) }
    if (url.includes('api.line.me')) { sent.push(JSON.parse(String(init?.body)).messages[0].text); return new Response('{}') }
    throw new Error(`unexpected fetch ${url}`)
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  await import('../../supabase/functions/line-webhook/index.ts')
})

beforeEach(() => { db.usage = []; db.triggers.clear(); sent = []; analyses = 0 })

async function line(source: Record<string, string>, message: { type: string; text?: string }) {
  const id = `m${++n}`
  const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source, message: { id, ...message } }] })
  const signature = createHmac('sha256', 'secret').update(body).digest('base64')
  await handler(new Request('https://db.test/fn', { method: 'POST', headers: { 'x-line-signature': signature }, body }))
}
const person = { type: 'user', userId: 'U1' }
const group = { type: 'group', groupId: 'C1', userId: 'U1' }
const photo = { type: 'image' }

describe('LINE daily scan limit', () => {
  it('analyzes two photos a day, then sends the person to the app', async () => {
    for (let i = 0; i < 3; i++) await line(person, photo)
    expect(analyses).toBe(2)
    expect(sent).toHaveLength(3)
    expect(sent[2]).toContain('2 scans')
    expect(sent[2]).toContain(PLAY)
    expect(sent[2]).toContain(APPLE)
  })

  it('holds a group chat to the same two a day', async () => {
    for (let i = 0; i < 3; i++) {
      await line(group, { type: 'text', text: '@Halal Formosa' })
      await line(group, photo)
    }
    expect(analyses).toBe(2)
    expect(sent.at(-1)).toContain(PLAY)
  })

  it('@usage counts against two', async () => {
    await line(person, photo)
    await line(person, { type: 'text', text: '@usage' })
    expect(sent.at(-1)).toContain('Used: 1/2')
    expect(sent.at(-1)).toContain('Remaining: 1')
  })
})
