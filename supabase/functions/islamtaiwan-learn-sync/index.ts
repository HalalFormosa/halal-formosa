import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

// Copies IslamTaiwan's public courses and articles into public.islamtaiwan_learn. Run once a day: the partner
// agreed to one read of their API a day. Content they removed is removed here too.
// Auth: x-cron-secret == CRON_SECRET.

const env = (name: string) => Deno.env.get(name) ?? "";
function secretKey(): string {
  try {
    const key = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}").default;
    if (typeof key === "string" && key !== "") return key;
  } catch { /* fall through to the legacy key */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}
const admin = createClient(env("SUPABASE_URL"), secretKey());

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

const API = "https://islam-taiwan.herokuapp.com/graphql";
const QUERY = `{
  videoCourses(limit: -1, sort: "created_at:desc") {
    title slug created_at updated_at thumbnail { url formats } languages { name }
    video_lessons { id title description video_url duration resource_title resource_url order }
  }
  contents(limit: -1, sort: "created_at:desc") {
    title slug content published_at created_at updated_at content_type { name } image { url formats }
  }
}`;

// deno-lint-ignore no-explicit-any
const picture = (x: any): string | null => {
  const file = Array.isArray(x) ? x[0] : x;
  return file?.formats?.small?.url ?? file?.url ?? null;
};

Deno.serve(async (req: Request) => {
  const cron = env("CRON_SECRET");
  if (cron === "" || req.headers.get("x-cron-secret") !== cron) return new Response("Unauthorized", { status: 401 });

  try {
    const response = await fetch(API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: QUERY }),
      signal: AbortSignal.timeout(90000),
    });
    const { data } = await response.json();
    // A broken or empty answer keeps the last good copy.
    if (!data?.videoCourses?.length || !data?.contents?.length) return json({ error: "no data from IslamTaiwan" }, 502);

    const now = new Date().toISOString();
    // deno-lint-ignore no-explicit-any
    const courses = data.videoCourses as any[], contents = data.contents as any[];
    const list = {
      courses: courses.map((c) => ({
        title: c.title, slug: c.slug, added: c.created_at, updated: c.updated_at, image: picture(c.thumbnail),
        lessons: c.video_lessons?.length ?? 0, languages: (c.languages ?? []).map((l: { name: string }) => l.name),
      })),
      articles: contents.slice(0, 6).map((c) => ({
        title: c.title, slug: c.slug, added: c.created_at, updated: c.updated_at,
        type: c.content_type?.name ?? null, image: picture(c.image),
      })),
    };
    const row = (kind: string, slug: string, d: unknown) => ({ kind, slug, data: d, fetched_at: now });
    const rows = [
      row("list", "", list),
      ...courses.filter((c) => c.slug).map((c) => row("course", c.slug, { title: c.title, video_lessons: c.video_lessons ?? [] })),
      ...contents.filter((c) => c.slug).map((c) =>
        row("article", c.slug, {
          title: c.title, content: c.content, published_at: c.published_at,
          image: c.image ? { url: (Array.isArray(c.image) ? c.image[0] : c.image)?.url } : null,
        })),
    ];

    const saved = await admin.from("islamtaiwan_learn").upsert(rows);
    if (saved.error) throw saved.error;
    const removed = await admin.from("islamtaiwan_learn").delete({ count: "exact" }).lt("fetched_at", now);
    if (removed.error) throw removed.error;
    return json({ courses: courses.length, contents: contents.length, removed: removed.count });
  } catch (e) {
    console.error("islamtaiwan-learn-sync", e);
    return json({ error: "sync failed" }, 500); // the details stay in the log
  }
});
