// supabase/functions/_shared/push.ts
//
// Sends a push straight to Google (Android) or Apple (iPhone), without OneSignal.
// No Deno globals and no URL imports here, so the unit tests can import this file from vitest
// (tests/unit/lib/push.spec.ts). Only Web APIs (fetch, crypto.subtle, btoa/atob).

export type PushMessage = {
  title: string
  body: string
  link?: string | null
  image?: string | null
  /** A newer message with the same id replaces the older one on the phone. */
  collapseId?: string | null
  /** Unix seconds. After this a phone that was offline no longer gets the message. */
  expiresAt?: number
  /**
   * Any UUID. Set for an app version that still has OneSignal inside: the message then goes out in OneSignal's own
   * format, so a tap opens the link and the picture shows. An Android phone that has been updated since ignores that
   * format, which is right: it has a new address by then and gets the message there.
   */
  oneSignalId?: string
}

/** The part of a message by which OneSignal's code in the app recognises it. */
const oneSignalCustom = (message: PushMessage) => ({ i: message.oneSignalId, a: message.link ? { link: message.link } : {} })
// reason is '' on success, otherwise Google's or Apple's own error code. dead = this token will never work again.
export type PushResult = { ok: boolean; status: number; reason: string; dead: boolean }

export type ServiceAccount = { project_id: string; client_email: string; private_key: string }
export type ApnsConfig = { key: string; keyId: string; teamId: string; bundleId: string }

const nowSeconds = () => Math.floor(Date.now() / 1000)

// The text in the phone's language. Texts use OneSignal's language codes (zh-Hant, zh-Hans); phones send the
// app's own (zh, zh-CN, ms-bn). English when there is no match.
export function pickText(texts: Record<string, string>, locale: string | null | undefined): string {
  const code = (locale ?? '').toLowerCase()
  const keys = code.startsWith('zh')
    ? [/cn|hans|sg/.test(code) ? 'zh-Hans' : 'zh-Hant', 'zh']
    : [locale ?? '', code.split(/[-_]/)[0]]
  for (const key of [...keys, 'en']) if (texts[key]) return texts[key]
  return Object.values(texts)[0] ?? ''
}

function base64Url(data: string | ArrayBuffer): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Accepts a key whose line breaks were lost or turned into a literal "\n" when it was pasted.
export function pemToBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s/g, '')
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0))
}

async function signJwt(header: object, claims: object, key: CryptoKey, algorithm: AlgorithmIdentifier | EcdsaParams) {
  const unsigned = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(claims))}`
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(unsigned))
  return `${unsigned}.${base64Url(signature)}`
}

// ---- Google (FCM HTTP v1) ----

let fcmToken = { value: '', expiresAt: 0 }

export async function fcmAccessToken(account: ServiceAccount): Promise<string> {
  const now = nowSeconds()
  if (fcmToken.expiresAt > now + 60) return fcmToken.value
  const key = await crypto.subtle.importKey(
    'pkcs8', pemToBytes(account.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  )
  const assertion = await signJwt(
    { alg: 'RS256', typ: 'JWT' },
    {
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    },
    key,
    'RSASSA-PKCS1-v1_5',
  )
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok || !data.access_token) throw new Error(`google_sign_in_failed: ${res.status} ${data.error ?? ''}`.trim())
  fcmToken = { value: data.access_token, expiresAt: now + (data.expires_in ?? 3600) }
  return fcmToken.value
}

export async function sendFcm(
  projectId: string, accessToken: string, deviceToken: string, message: PushMessage,
): Promise<PushResult> {
  const delivery = {
    priority: 'HIGH',
    ttl: message.expiresAt ? `${Math.max(0, message.expiresAt - nowSeconds())}s` : undefined,
  }
  const content = message.oneSignalId
    ? {
      data: {
        custom: JSON.stringify(oneSignalCustom(message)), title: message.title, alert: message.body,
        ...(message.image ? { bicon: message.image } : {}),
      },
      android: { ...delivery, collapse_key: message.collapseId ?? undefined },
    }
    : {
      notification: { title: message.title, body: message.body, image: message.image ?? undefined },
      data: message.link ? { link: message.link } : undefined,
      android: { ...delivery, notification: message.collapseId ? { tag: message.collapseId } : undefined },
    }
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token: deviceToken, ...content } }),
  })
  const data = await res.json().catch(() => ({}))
  if (res.ok) return { ok: true, status: res.status, reason: '', dead: false }
  // The exact code (UNREGISTERED, SENDER_ID_MISMATCH) is in details; error.status is the general one.
  const details: { errorCode?: string; fieldViolations?: { field?: string }[] }[] = data.error?.details ?? []
  const badToken = details.some((d) => d.fieldViolations?.some((v) => v.field === 'message.token'))
  const reason = badToken
    ? 'INVALID_TOKEN'
    : details.find((d) => d.errorCode)?.errorCode ?? data.error?.status ?? 'unknown'
  return { ok: false, status: res.status, reason, dead: badToken || reason === 'UNREGISTERED' }
}

// ---- Apple (APNs) ----

let apnsToken = { value: '', issuedAt: 0 }

// Apple refuses a token older than 60 minutes, and a new one more often than every 20.
export const APNS_TOKEN_SECONDS = 40 * 60

export async function apnsJwt(config: ApnsConfig): Promise<{ value: string; issuedAt: number }> {
  const now = nowSeconds()
  if (now - apnsToken.issuedAt < APNS_TOKEN_SECONDS) return apnsToken
  const key = await crypto.subtle.importKey(
    'pkcs8', pemToBytes(config.key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  )
  const value = await signJwt(
    { alg: 'ES256', kid: config.keyId },
    { iss: config.teamId, iat: now },
    key,
    { name: 'ECDSA', hash: 'SHA-256' },
  )
  apnsToken = { value, issuedAt: now }
  return apnsToken
}

export async function sendApns(
  bundleId: string, jwt: string, deviceToken: string, message: PushMessage,
): Promise<PushResult> {
  const headers: Record<string, string> = {
    authorization: `bearer ${jwt}`,
    'apns-topic': bundleId,
    'apns-push-type': 'alert',
    'apns-priority': '10',
  }
  if (message.expiresAt) headers['apns-expiration'] = String(message.expiresAt)
  if (message.collapseId) headers['apns-collapse-id'] = message.collapseId.slice(0, 64) // Apple's limit
  const res = await fetch(`https://api.push.apple.com/3/device/${deviceToken}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      aps: {
        alert: { title: message.title, body: message.body },
        sound: 'default',
        // Lets the app's notification extension add the picture.
        ...(message.image ? { 'mutable-content': 1 } : {}),
      },
      link: message.link ?? undefined,
      image: message.image ?? undefined,
      // Added, not instead: an iPhone keeps its address when the app is updated, so either version may get this.
      ...(message.oneSignalId
        ? { custom: oneSignalCustom(message), att: message.image ? { id: message.image } : undefined }
        : {}),
    }),
  })
  const data = await res.json().catch(() => ({})) // empty body on success
  const reason = res.ok ? '' : data.reason ?? 'unknown'
  return { ok: res.ok, status: res.status, reason, dead: res.status === 410 || reason === 'BadDeviceToken' }
}
