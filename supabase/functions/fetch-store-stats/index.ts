import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { fetchAppStore, fetchPlay, type FetchResult } from "./sources.ts";

// Daily store statistics. Reads Google Play's report files and App Store Connect's analytics reports and writes them
// to public.store_daily_stats. A store whose secrets are not set yet is skipped.
// Auth: x-cron-secret == CRON_SECRET, or the service role bearer.
// Query: ?dry_run=1 fetches but writes nothing; ?months=N re-reads that many Play months (default 2, max 24).

const env = (name: string) => Deno.env.get(name) ?? "";
const LEGACY_SERVICE_ROLE = env("SUPABASE_SERVICE_ROLE_KEY");
function secretKey(): string {
  try {
    const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
    if (typeof key === "string" && key !== "") return key;
  } catch { /* fall through to the legacy key */ }
  return LEGACY_SERVICE_ROLE;
}
const admin = createClient(env("SUPABASE_URL"), secretKey());

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

const PACKAGE_NAME = env("PLAY_PACKAGE_NAME") || "com.rcreative.halalformosa";

function sources(months: number): { name: string; configured: boolean; run: () => Promise<FetchResult> }[] {
  const now = new Date();
  return [
    {
      name: "play",
      configured: !!(env("PLAY_SERVICE_ACCOUNT_JSON") && env("PLAY_REPORTS_BUCKET")),
      run: () => fetchPlay({ serviceAccount: env("PLAY_SERVICE_ACCOUNT_JSON"), bucket: env("PLAY_REPORTS_BUCKET"), packageName: PACKAGE_NAME }, months, now),
    },
    {
      name: "app_store",
      configured: !!(env("ASC_KEY_ID") && env("ASC_ISSUER_ID") && env("ASC_PRIVATE_KEY") && env("ASC_APP_ID")),
      run: () => fetchAppStore({ keyId: env("ASC_KEY_ID"), issuerId: env("ASC_ISSUER_ID"), privateKey: env("ASC_PRIVATE_KEY"), appId: env("ASC_APP_ID") }, now),
    },
  ];
}

Deno.serve(async (req: Request) => {
  const cron = env("CRON_SECRET");
  const bySecret = cron !== "" && req.headers.get("x-cron-secret") === cron;
  const byServiceRole = LEGACY_SERVICE_ROLE !== "" && req.headers.get("authorization") === `Bearer ${LEGACY_SERVICE_ROLE}`;
  if (!bySecret && !byServiceRole) return new Response("Unauthorized", { status: 401 });

  const url = new URL(req.url);
  const dryRun = url.searchParams.get("dry_run") === "1";
  const months = Math.min(Math.max(Math.trunc(Number(url.searchParams.get("months") ?? "2")) || 2, 1), 24);

  const summary: Record<string, unknown> = {};
  let problems = 0;
  for (const source of sources(months)) {
    if (!source.configured) {
      summary[source.name] = "not configured";
      continue;
    }
    try {
      const result = await source.run();
      let rows = 0;
      for (const batch of result.batches) {
        if (!batch.length) continue;
        rows += batch.length;
        if (dryRun) continue;
        const updated_at = new Date().toISOString();
        const { error } = await admin.from("store_daily_stats").upsert(batch.map((r) => ({ ...r, updated_at })), { onConflict: "store,date,country" });
        if (error) result.problems.push(`Saving failed: ${error.message}`);
      }
      problems += result.problems.length;
      summary[source.name] = { rows, problems: result.problems };
    } catch (err) {
      problems++;
      summary[source.name] = { rows: 0, problems: [err instanceof Error ? err.message : String(err)] };
    }
  }

  if (!dryRun) {
    await admin.from("ops_events").insert({ source: "fetch-store-stats", level: problems ? "warn" : "info", event: "store_stats_run", detail: summary });
  }
  return json({ ok: problems === 0, dry_run: dryRun, ...summary });
});
