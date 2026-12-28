// supabase/functions/google-ocr/index.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  bearerToken, cleanDeviceId, clientIp, guestRefusalBody, hashIp, tokenClaimsAnonymous,
  GUEST_SCAN_UNAVAILABLE, limitGuestText, sendGuestPauseAlert, type GuestReason,
} from "../_shared/guestScan.ts";
console.info("🚀 google-ocr function deployed");

// ------------------ Caller authentication ------------------
// This function spends money (Google Vision + Translate), so callers must be the server itself
// (service role key, e.g. analyze-product) or a signed-in user (their access token).
// The public anon key alone is NOT enough. Enforcement is switched on/off with app_config.enforce_ocr_auth
// ('true' / 'false') so it can be enabled once every supported app build sends the user's token.
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
// Server key: the new `default` secret key (SUPABASE_SECRET_KEYS is a JSON object keyed by key name),
// falling back to the legacy service_role key until that one is deactivated.
function readSecretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (typeof key === "string" && key !== "") return key;
  } catch { /* fall through to the legacy key */ }
  return "";
}
const SECRET_KEY = readSecretKey();
const LEGACY_SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
// Function-to-function auth: the new secret key travels in x-internal-key (a secret key can't go in
// Authorization: Bearer); the legacy service_role bearer is still accepted until that key is deactivated.
function isInternalCall(req: Request): boolean {
  const internal = req.headers.get("x-internal-key") ?? "";
  if (SECRET_KEY !== "" && internal === SECRET_KEY) return true;
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  return LEGACY_SERVICE_ROLE !== "" && bearer === LEGACY_SERVICE_ROLE;
}
const admin = createClient(SUPABASE_URL!, SECRET_KEY || LEGACY_SERVICE_ROLE);
const MAX_IMAGE_BASE64_CHARS = 12_000_000; // ~9 MB of image data; Vision rejects anything over 10 MB anyway

// Who is calling: ok = the server or a signed-in user; user = that user (null for the server / no user).
// An anonymous (guest) user is "ok" here too: the guest allowance check below decides whether they may spend.
type Caller = { ok: boolean; internal: boolean; user: { id: string; is_anonymous?: boolean } | null };
async function isAuthorizedCaller(req: Request): Promise<Caller> {
  if (isInternalCall(req)) return { ok: true, internal: true, user: null };
  const token = bearerToken(req.headers);
  if (!token) return { ok: false, internal: false, user: null };
  try {
    const { data, error } = await admin.auth.getUser(token); // fails for the anon key (no user)
    if (error || !data?.user) return { ok: false, internal: false, user: null };
    return { ok: true, internal: false, user: data.user };
  } catch {
    return { ok: false, internal: false, user: null };
  }
}

// Guest scan (one free scan a day without an account). Salt for hashing the caller's network address; when it
// is missing, guests are refused (fail closed) and members are not affected.
const GUEST_IP_SALT = Deno.env.get("GUEST_IP_SALT") ?? "";
const ALERT_WEBHOOK = Deno.env.get("DISCORD_WEBHOOK_URL_ALERTS") ?? Deno.env.get("DISCORD_WEBHOOK_URL") ?? "";

let enforceCache = { value: false, at: 0 };
async function authEnforced(): Promise<boolean> {
  if (Date.now() - enforceCache.at < 10_000) return enforceCache.value;
  try {
    const { data } = await admin.from("app_config").select("value").eq("key", "enforce_ocr_auth").maybeSingle();
    enforceCache = { value: String(data?.value ?? "false").toLowerCase() === "true", at: Date.now() };
  } catch {
    enforceCache = { value: enforceCache.value, at: Date.now() }; // keep last known value on DB errors
  }
  return enforceCache.value;
}

// ------------------ Helpers ------------------
// Convert PEM private key -> DER (Uint8Array)
function pemToDer(pem: string) {
  const base64 = pem.replace(/-----BEGIN PRIVATE KEY-----/, "").replace(/-----END PRIVATE KEY-----/, "").replace(/\s+/g, "");
  return Uint8Array.from(atob(base64), (c)=>c.charCodeAt(0));
}
// Base64url encoding
function base64url(input: string | Uint8Array) {
  const bin = typeof input === "string" ? input : String.fromCharCode(...input);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Create Google OAuth2 access token
async function getAccessToken() {
  const clientEmail = Deno.env.get("GCP_CLIENT_EMAIL");
  const privateKey = Deno.env.get("GCP_PRIVATE_KEY")?.replace(/\\n/g, "\n");
  console.log("🔑 GCP_CLIENT_EMAIL present:", !!clientEmail);
  console.log("🔑 GCP_PRIVATE_KEY present:", !!privateKey);
  if (!clientEmail || !privateKey) {
    throw new Error("Missing GCP_CLIENT_EMAIL or GCP_PRIVATE_KEY");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: "RS256",
    typ: "JWT"
  };
  const claim = {
    iss: clientEmail,
    scope: "https://www.googleapis.com/auth/cloud-platform",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now
  };
  const jwtHeader = base64url(JSON.stringify(header));
  const jwtClaim = base64url(JSON.stringify(claim));
  const toSign = `${jwtHeader}.${jwtClaim}`;
  const keyData = pemToDer(privateKey);
  const key = await crypto.subtle.importKey("pkcs8", keyData, {
    name: "RSASSA-PKCS1-v1_5",
    hash: "SHA-256"
  }, false, [
    "sign"
  ]);
  const sigBuf = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(toSign));
  const signature = base64url(new Uint8Array(sigBuf));
  const jwt = `${toSign}.${signature}`;
  console.log("🪪 JWT built, requesting Google OAuth token…");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt
    })
  });
  const json = await res.json();
  console.log("📡 Google OAuth response:", res.status, res.statusText, json.error ?? "token received");
  if (!json.access_token) {
    throw new Error("Failed to fetch access token");
  }
  return json.access_token;
}

async function translateText(text: string, target: string = "en") {
  const apiKey = Deno.env.get("GOOGLE_TRANSLATION_API_KEY");
  if (!apiKey) {
    throw new Error("Missing GOOGLE_TRANSLATION_API_KEY secret");
  }
  const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${apiKey}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      q: text,
      target: target,
      format: "text"
    })
  });
  const json = await res.json();
  if (json.error) {
    console.error("❌ Translation API error:", json.error);
    return "";
  }
  return json.data?.translations?.[0]?.translatedText || "";
}

// ------------------ Main ------------------
Deno.serve(async (req)=>{
  const requestHeaders = req.headers.get("Access-Control-Request-Headers");
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": requestHeaders || "authorization, x-client-info, apikey, content-type, x-api-key, x-csrf-token, x-recaptcha-token, x-app-client, x-device-id"
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders
    });
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders
    }
  });
  // Set once a guest's scan has been counted, so a scan that gives no text can be given back.
  let guestHold: { user: string; device: string; ipHash: string } | null = null;
  const releaseGuest = async () => {
    if (!guestHold) return;
    const hold = guestHold;
    guestHold = null;
    const { error } = await admin.rpc("release_guest_scan", { p_user: hold.user, p_device: hold.device, p_ip_hash: hold.ipHash });
    if (error) console.error("❌ google-ocr: release_guest_scan failed:", error.message);
  };
  try {
    console.log("📥 Incoming request:", req.method, req.url);
    // ✅ Optional secret check (set GOOGLE_OCR_KEY in project env)
    const apiKey = req.headers.get("x-api-key");
    const expectedKey = Deno.env.get("GOOGLE_OCR_KEY");
    if (expectedKey && apiKey !== expectedKey) {
      console.warn("❌ Invalid or missing X-API-KEY");
      return new Response(JSON.stringify({
        error: "Unauthorized"
      }), {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders
        }
      });
    }
    // Caller must be the server or a signed-in user (see top of file).
    const caller = await isAuthorizedCaller(req);
    if (!caller.ok) {
      // A guest token that does not verify (expired, revoked) is never let through, enforcement on or off.
      if (tokenClaimsAnonymous(bearerToken(req.headers)) || await authEnforced()) {
        console.warn("⛔ google-ocr: rejected caller without a valid user/service token");
        return new Response(JSON.stringify({
          error: "Unauthorized"
        }), {
          status: 401,
          headers: {
            "Content-Type": "application/json",
            ...corsHeaders
          }
        });
      }
      console.warn("⚠️ google-ocr: unauthenticated call allowed (enforcement off)");
    }
    // Parse body
    const { imageBase64, translate = false } = await req.json();
    if (typeof imageBase64 === "string" && imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
      return new Response(JSON.stringify({
        error: "Image too large"
      }), {
        status: 413,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders
        }
      });
    }
    if (!imageBase64) {
      return new Response(JSON.stringify({
        error: "Missing imageBase64"
      }), {
        status: 400,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders
        }
      });
    }
    // Guest (anonymous user): spend only within the guest allowance, checked and counted BEFORE any Google call.
    // Members and the server skip this block entirely.
    if (!caller.internal && caller.user?.is_anonymous === true) {
      if (!GUEST_IP_SALT) {
        console.error("⛔ google-ocr: GUEST_IP_SALT is not set, guest scans refused");
        return json(GUEST_SCAN_UNAVAILABLE, 503);
      }
      const device = cleanDeviceId(req.headers.get("x-device-id"));
      const ipHash = await hashIp(clientIp(req.headers), GUEST_IP_SALT);
      const { data: verdict, error: consumeError } = await admin.rpc("consume_guest_scan", {
        p_user: caller.user.id, p_device: device, p_ip_hash: ipHash
      });
      if (consumeError || !verdict || typeof verdict !== "object") {
        console.error("⛔ google-ocr: consume_guest_scan failed, guest refused:", consumeError?.message ?? "no answer");
        return json(GUEST_SCAN_UNAVAILABLE, 503);
      }
      if (verdict.allowed !== true) {
        const reason = String(verdict.reason ?? "disabled") as GuestReason;
        console.warn("🛑 google-ocr: guest scan refused:", reason);
        return json(guestRefusalBody(reason), 429);
      }
      guestHold = { user: caller.user.id, device, ipHash };
      // This scan reached the hourly limit: guest scanning is now closed for the day.
      if (verdict.paused_now === true) await sendGuestPauseAlert(ALERT_WEBHOOK, verdict.hourly, fetch);
    }
    console.log("🖼️ Image received (length):", imageBase64.length, "Translate:", translate);
    // Get Google Vision access token
    const token = await getAccessToken();
    // Call Vision API
    const visionRes = await fetch("https://vision.googleapis.com/v1/images:annotate", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        requests: [
          {
            image: {
              content: imageBase64
            },
            features: [
              {
                type: "DOCUMENT_TEXT_DETECTION"
              }
            ]
          }
        ]
      })
    });
    console.log("📡 Vision API response:", visionRes.status, visionRes.statusText);
    const result = await visionRes.json();
    console.log("📦 Vision API JSON keys:", Object.keys(result));
    const response = result?.responses?.[0];
    const text = response?.fullTextAnnotation?.text ?? response?.textAnnotations?.[0]?.description ?? "";
    const words = [];
    if (response?.fullTextAnnotation?.pages) {
      for (const page of response.fullTextAnnotation.pages){
        for (const block of page.blocks || []){
          for (const paragraph of block.paragraphs || []){
            for (const word of paragraph.words || []){
              const description = (word.symbols || []).map((s: any)=>s.text).join("");
              const vertices = word.boundingBox?.vertices?.map((v: any)=>({
                  x: v.x || 0,
                  y: v.y || 0
                })) || [];
              words.push({
                description,
                vertices
              });
            }
          }
        }
      }
    }
    console.log("✅ OCR extracted text length:", text.length);
    // A guest photo with no text gives the scan back (the paid attempt stays counted).
    if (!text.trim()) await releaseGuest();

    let translatedText = "";
    if (translate && text.trim()) {
      console.log("🌍 Translating text...");
      translatedText = await translateText(guestHold ? limitGuestText(text) : text);
      console.log("✅ Translation complete.");
    }

    return new Response(JSON.stringify({
      text,
      translatedText,
      words
    }), {
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders
      }
    });
  } catch (err) {
    console.error("❌ google-ocr error:", err);
    // The guest got no result: give the scan back (the paid attempt stays counted).
    try { await releaseGuest(); } catch (e) { console.error("❌ google-ocr: release after error failed:", e); }
    return new Response(JSON.stringify({
      error: "Text recognition failed. Please try again."
    }), {
      status: 500,
      headers: {
        "Content-Type": "application/json",
        ...corsHeaders
      }
    });
  }
});
