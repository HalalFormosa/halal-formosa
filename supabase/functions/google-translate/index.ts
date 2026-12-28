// supabase/functions/google-translate/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { bearerToken, guestRefusalBody, limitGuestText, tokenClaimsAnonymous, GUEST_SCAN_UNAVAILABLE } from "../_shared/guestScan.ts";

// Guest callers (anonymous users) are checked through the database (consume_guest_translate, service role):
// at most 3 translations a day, and only after a counted guest scan today. Everyone else is unchanged.
function readSecretKey(): string {
  try {
    const key = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default;
    if (typeof key === "string" && key !== "") return key;
  } catch { /* fall through to the legacy key */ }
  return "";
}
const SERVER_KEY = readSecretKey() || (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
const admin = SERVER_KEY ? createClient(Deno.env.get("SUPABASE_URL") ?? "", SERVER_KEY) : null;

const MAX_TEXT_CHARS = 5000; // an ingredient label is a few hundred characters
const TARGETS = new Set(["en", "id", "zh-TW", "zh-CN", "ar", "ms"]);

Deno.serve(async (req) => {
  const requestHeaders = req.headers.get("Access-Control-Request-Headers");
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": requestHeaders || "authorization, x-client-info, apikey, content-type, x-csrf-token, x-recaptcha-token, x-app-client",
  };
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  let body: { text?: unknown; target?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Missing text" }, 400);
  }
  const text = typeof body.text === "string" ? body.text.slice(0, MAX_TEXT_CHARS) : "";
  if (!text.trim()) return json({ error: "Missing text" }, 400);
  const target = typeof body.target === "string" && TARGETS.has(body.target) ? body.target : "en";

  const apiKey = Deno.env.get("GOOGLE_TRANSLATION_API_KEY");
  if (!apiKey) {
    console.error("GOOGLE_TRANSLATION_API_KEY secret is not set");
    return json({ error: "Translation is temporarily unavailable." }, 503);
  }

  // Guest (anonymous user): verify the token, then let the database decide and count (fail closed).
  // The claim is read first only to skip this lookup for everyone else; a forged claim only refuses its sender.
  const token = bearerToken(req.headers);
  let q = text;
  if (tokenClaimsAnonymous(token)) {
    if (!admin) {
      console.error("google-translate: no server key, guest refused");
      return json(GUEST_SCAN_UNAVAILABLE, 503);
    }
    const { data: userData, error: authError } = await admin.auth.getUser(token);
    if (authError || !userData?.user) return json({ error: "Unauthorized" }, 401);
    if (userData.user.is_anonymous === true) {
      const { data: allowed, error } = await admin.rpc("consume_guest_translate", { p_user: userData.user.id });
      if (error) {
        console.error("google-translate: consume_guest_translate failed, guest refused:", error.message);
        return json(GUEST_SCAN_UNAVAILABLE, 503);
      }
      if (allowed !== true) {
        console.warn("google-translate: guest translation refused");
        return json(guestRefusalBody("attempts"), 429);
      }
      q = limitGuestText(text);
    }
  }

  try {
    const res = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${apiKey}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, target, format: "text" }),
    });
    const data = await res.json();
    if (data.error) {
      // Real reason stays in the logs; callers only see a generic message.
      console.error("Google Translate error", data.error.code, data.error.message);
      return json({ error: "Translation is temporarily unavailable." }, 503);
    }
    return json({ translatedText: data.data?.translations?.[0]?.translatedText || "" });
  } catch (err) {
    console.error("google-translate failed:", err);
    return json({ error: "Translation is temporarily unavailable." }, 503);
  }
});
